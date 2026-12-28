# Decodifica imágenes con Pillow y PDF con PyMuPDF. Escribe los píxeles RGBA en <archivo>.rgba y las medidas como JSON.
import json, sys
from PIL import Image

out = []
for path in sys.argv[1:]:
    if path.endswith('.pdf'):
        import pymupdf
        doc = pymupdf.open(path)
        pages, raw = [], b''
        for p in doc:
            xref = p.get_images()[0][0]
            pix = pymupdf.Pixmap(doc, xref)
            pages.append([pix.width, pix.height, round(p.rect.width, 2), round(p.rect.height, 2)])
            raw += Image.frombytes('RGB', (pix.width, pix.height), pix.samples).convert('RGBA').tobytes()
        out.append({'pages': pages, 'repaired': doc.is_repaired})
    else:
        im = Image.open(path)
        dpi = [round(float(x), 1) for x in im.info.get('dpi', (0, 0))]
        out.append({'format': im.format, 'mode': im.mode, 'size': im.size, 'dpi': dpi, 'frames': getattr(im, 'n_frames', 1)})
        raw = im.convert('RGBA').tobytes()
    open(path + '.rgba', 'wb').write(raw)
print(json.dumps(out))
