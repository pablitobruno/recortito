# Solo Windows PowerShell 5.1: la version 7 ya no sabe usar WinRT. Este archivo va en ASCII porque 5.1 no lee UTF-8 sin BOM.
# Un JSON por linea: {"id":1,"path":"C:\\x.png","lang":"es-MX","scale":2} -> {"id":1,"lines":[[{"t","x","y","w","h"}]]} o {"id":1,"error":"..."}
# scale amplia antes de leer; las cajas vuelven en pixeles de la imagen original.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
$stdin = New-Object System.IO.StreamReader ([Console]::OpenStandardInput()), (New-Object System.Text.UTF8Encoding $false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapTransform, Windows.Graphics, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
function Wait-Op($op, [Type]$type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(); $t.Result }
function Send-Json($o) { [Console]::Out.WriteLine((ConvertTo-Json $o -Compress -Depth 6)); [Console]::Out.Flush() }
Send-Json @{ ready = $true; max = [Windows.Media.Ocr.OcrEngine]::MaxImageDimension; langs = @([Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages | ForEach-Object { $_.LanguageTag }) }
while ($null -ne ($line = $stdin.ReadLine())) {
  if (-not $line) { continue }
  $id = $null; $st = $null; $bmp = $null
  try {
    $q = ConvertFrom-Json $line; $id = $q.id
    $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage((New-Object Windows.Globalization.Language $q.lang))
    if ($null -eq $engine) { throw 'no-ocr-language' }
    $file = Wait-Op ([Windows.Storage.StorageFile]::GetFileFromPathAsync($q.path)) ([Windows.Storage.StorageFile])
    $st = Wait-Op ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $dec = Wait-Op ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($st)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $k = [double]$q.scale
    $tr = New-Object Windows.Graphics.Imaging.BitmapTransform
    if ($k -ne 1) {
      $tr.ScaledWidth = [uint32][Math]::Round($dec.PixelWidth * $k); $tr.ScaledHeight = [uint32][Math]::Round($dec.PixelHeight * $k)
      $tr.InterpolationMode = [Windows.Graphics.Imaging.BitmapInterpolationMode]::Cubic
    }
    $bmp = Wait-Op ($dec.GetSoftwareBitmapAsync([Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8, [Windows.Graphics.Imaging.BitmapAlphaMode]::Premultiplied, $tr, [Windows.Graphics.Imaging.ExifOrientationMode]::IgnoreExifOrientation, [Windows.Graphics.Imaging.ColorManagementMode]::DoNotColorManage)) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $res = Wait-Op ($engine.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])
    $lines = @($res.Lines | ForEach-Object { , @($_.Words | ForEach-Object { $r = $_.BoundingRect; @{ t = $_.Text; x = $r.X / $k; y = $r.Y / $k; w = $r.Width / $k; h = $r.Height / $k } }) })
    Send-Json @{ id = $id; lines = $lines }
  } catch { Send-Json @{ id = $id; error = $_.Exception.GetBaseException().Message } }
  finally { if ($bmp) { $bmp.Dispose() }; if ($st) { $st.Dispose() } }
}
