// SIN COMPILAR Y SIN USAR TODAVÍA: escrito en Windows a partir de la documentación de Apple. Ver README.md.
// Solo API pública de AppKit. En Electron para macOS el hilo de JavaScript del proceso principal es el de AppKit.
#import <AppKit/AppKit.h>
#include <node_api.h>
#include <string>

typedef void (^BarAction)(NSString *itemId);

static const CGFloat kPad = 6, kButton = 40, kGroupGap = 12, kBottom = 24;

#pragma mark - Botones

@interface RecortitoButton : NSButton
@property(nonatomic) BOOL chosen;
@end

@implementation RecortitoButton
// La barra posterior nunca es la ventana activa: sin esto se perdería el primer clic.
- (BOOL)acceptsFirstMouse:(NSEvent *)event { return YES; }
- (void)drawRect:(NSRect)dirty {
  if (self.chosen) {
    // Relleno común: no se pone vidrio sobre vidrio.
    [NSColor.quaternarySystemFillColor setFill];
    CGFloat r = NSHeight(self.bounds) / 2;
    [[NSBezierPath bezierPathWithRoundedRect:self.bounds xRadius:r yRadius:r] fill];
  }
  [super drawRect:dirty];
}
@end

@interface RecortitoPanel : NSPanel
@end
@implementation RecortitoPanel
- (BOOL)canBecomeKeyWindow { return NO; }
- (BOOL)canBecomeMainWindow { return NO; }
@end

#pragma mark - Barra

API_AVAILABLE(macos(26.0))
@interface RecortitoBar : NSObject
- (instancetype)initWithItems:(NSArray<NSDictionary *> *)items onAction:(BarAction)onAction;
- (void)attachTo:(NSView *)root;
- (void)openPanelAtX:(CGFloat)x y:(CGFloat)y;
- (void)setItems:(NSArray<NSDictionary *> *)items;
- (void)close;
@end

@implementation RecortitoBar {
  BarAction _onAction;
  NSGlassEffectContainerView *_container;
  NSGlassEffectView *_glass;
  NSLayoutConstraint *_width, *_height;
  RecortitoPanel *_panel;
}

- (instancetype)initWithItems:(NSArray<NSDictionary *> *)items onAction:(BarAction)onAction {
  if (!(self = [super init])) return nil;
  _onAction = [onAction copy];
  _glass = [[NSGlassEffectView alloc] initWithFrame:NSZeroRect];
  _glass.style = NSGlassEffectViewStyleRegular;
#if __MAC_OS_X_VERSION_MAX_ALLOWED >= 270000
  if (@available(macOS 27.0, *)) _glass.effectIsInteractive = YES;
#endif
  _container = [[NSGlassEffectContainerView alloc] initWithFrame:NSZeroRect];
  _container.contentView = _glass;
  _container.translatesAutoresizingMaskIntoConstraints = NO;
  _width = [_container.widthAnchor constraintEqualToConstant:0];
  _height = [_container.heightAnchor constraintEqualToConstant:0];
  [NSLayoutConstraint activateConstraints:@[_width, _height]];
  [self setItems:items];
  return self;
}

- (NSButton *)buttonFor:(NSDictionary *)item {
  NSString *label = item[@"label"] ?: @"";
  BOOL chosen = [item[@"selected"] boolValue];
  RecortitoButton *b = [RecortitoButton buttonWithTitle:label target:self action:@selector(tap:)];
  b.identifier = item[@"id"];
  b.toolTip = label;
  b.accessibilityLabel = label;
  b.enabled = ![item[@"disabled"] boolValue];
  b.controlSize = NSControlSizeLarge;
  if ([item[@"primary"] boolValue]) {
    b.bezelColor = NSColor.controlAccentColor;
  } else {
    NSString *name = chosen && item[@"selectedSymbol"] ? item[@"selectedSymbol"] : item[@"symbol"];
    NSImage *image = name ? [NSImage imageWithSystemSymbolName:name accessibilityDescription:label] : nil;
    b.bordered = NO;
    b.chosen = chosen;
    b.accessibilitySelected = chosen;
    // Si el símbolo no existe en este macOS queda el texto: nunca un botón vacío.
    if (image) { b.image = image; b.imagePosition = NSImageOnly; }
  }
  [NSLayoutConstraint activateConstraints:@[
    [b.heightAnchor constraintEqualToConstant:kButton],
    [b.widthAnchor constraintGreaterThanOrEqualToConstant:kButton]
  ]];
  return b;
}

- (void)setItems:(NSArray<NSDictionary *> *)items {
  NSStackView *stack = [NSStackView stackViewWithViews:@[]];
  stack.orientation = NSUserInterfaceLayoutOrientationHorizontal;
  stack.spacing = 2;
  stack.edgeInsets = NSEdgeInsetsMake(kPad, kPad, kPad, kPad);
  for (NSDictionary *item in items) {
    NSView *before = stack.arrangedSubviews.lastObject;
    if (before && [item[@"startsGroup"] boolValue]) [stack setCustomSpacing:kGroupGap afterView:before];
    [stack addArrangedSubview:[self buttonFor:item]];
  }
  NSSize size = stack.fittingSize;
  // El contenido va adentro del vidrio, no como vista hermana: así el sistema adapta el color de los textos.
  _glass.contentView = stack;
  _glass.cornerRadius = size.height / 2;
  _width.constant = size.width;
  _height.constant = size.height;
  if (_panel) {
    NSRect f = _panel.frame;
    [_panel setFrame:NSMakeRect(NSMidX(f) - size.width / 2, NSMaxY(f) - size.height, size.width, size.height) display:YES];
  }
}

- (void)tap:(NSButton *)sender {
  // Quien recibe la acción puede cerrar esta misma barra.
  BarAction action = _onAction;
  if (action && sender.identifier) action(sender.identifier);
}

- (void)attachTo:(NSView *)root {
  // Encima de la vista de Chromium: el vidrio toma la captura congelada que dibuja la página.
  [root addSubview:_container positioned:NSWindowAbove relativeTo:nil];
  [NSLayoutConstraint activateConstraints:@[
    [_container.centerXAnchor constraintEqualToAnchor:root.centerXAnchor],
    [_container.bottomAnchor constraintEqualToAnchor:root.bottomAnchor constant:-kBottom]
  ]];
}

- (void)openPanelAtX:(CGFloat)x y:(CGFloat)y {
  NSSize size = NSMakeSize(_width.constant, _height.constant);
  // Electron mide desde arriba y AppKit desde abajo del monitor principal, que es siempre el primero de la lista.
  CGFloat top = NSMaxY(NSScreen.screens.firstObject.frame) - y;
  _panel = [[RecortitoPanel alloc] initWithContentRect:NSMakeRect(x - size.width / 2, top - size.height, size.width, size.height)
                                            styleMask:NSWindowStyleMaskBorderless | NSWindowStyleMaskNonactivatingPanel
                                              backing:NSBackingStoreBuffered
                                                defer:NO];
  _panel.releasedWhenClosed = NO;
  _panel.hidesOnDeactivate = NO;
  _panel.opaque = NO;
  _panel.backgroundColor = NSColor.clearColor;
  _panel.level = NSStatusWindowLevel;
  _panel.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces | NSWindowCollectionBehaviorFullScreenAuxiliary;
  NSView *root = _panel.contentView;
  [root addSubview:_container];
  [NSLayoutConstraint activateConstraints:@[
    [_container.centerXAnchor constraintEqualToAnchor:root.centerXAnchor],
    [_container.topAnchor constraintEqualToAnchor:root.topAnchor]
  ]];
  [_panel orderFrontRegardless];
}

- (void)close {
  _onAction = nil;
  [_container removeFromSuperview];
  [_panel close];
  _panel = nil;
}
@end

#pragma mark - Node-API

// NSMutableDictionary<NSNumber *, RecortitoBar *>; el tipo queda afuera porque la clase solo existe desde macOS 26.
static NSMutableDictionary<NSNumber *, id> *bars;
static int32_t nextBar = 1;

static napi_value Fail(napi_env env, const char *message) {
  napi_throw_error(env, nullptr, message);
  return nullptr;
}

static NSArray<NSDictionary *> *ReadItems(napi_env env, napi_value value) {
  size_t length = 0;
  if (napi_get_value_string_utf8(env, value, nullptr, 0, &length) != napi_ok) return nil;
  std::string text(length + 1, '\0');
  if (napi_get_value_string_utf8(env, value, text.data(), text.size(), &length) != napi_ok) return nil;
  id json = [NSJSONSerialization JSONObjectWithData:[NSData dataWithBytes:text.data() length:length] options:0 error:nil];
  if (![json isKindOfClass:NSArray.class]) return nil;
  for (id item in json) {
    if (![item isKindOfClass:NSDictionary.class] || ![item[@"id"] isKindOfClass:NSString.class]) return nil;
    // Un null de JSON llega como NSNull y haría fallar a AppKit.
    for (NSString *key in @[@"label", @"symbol", @"selectedSymbol"]) {
      if (item[key] && ![item[key] isKindOfClass:NSString.class]) return nil;
    }
    for (NSString *key in @[@"primary", @"selected", @"disabled", @"startsGroup"]) {
      if (item[key] && ![item[key] isKindOfClass:NSNumber.class]) return nil;
    }
  }
  return json;
}

/** Dueño de la función de JavaScript: la suelta cuando la barra deja de usarla. */
@interface RecortitoCallback : NSObject
@end
@implementation RecortitoCallback {
  napi_env _env;
  napi_ref _fn;
  napi_async_context _context;
}
- (instancetype)initWithEnv:(napi_env)env fn:(napi_value)fn {
  if (!(self = [super init])) return nil;
  _env = env;
  napi_value name;
  napi_create_reference(env, fn, 1, &_fn);
  napi_create_string_utf8(env, "recortito:barra", NAPI_AUTO_LENGTH, &name);
  napi_async_init(env, nullptr, name, &_context);
  return self;
}
- (void)call:(NSString *)itemId {
  napi_handle_scope scope;
  if (napi_open_handle_scope(_env, &scope) != napi_ok) return;
  napi_value fn, self_, arg, result;
  napi_get_reference_value(_env, _fn, &fn);
  napi_get_global(_env, &self_);
  napi_create_string_utf8(_env, itemId.UTF8String, NAPI_AUTO_LENGTH, &arg);
  if (napi_make_callback(_env, _context, self_, fn, 1, &arg, &result) == napi_pending_exception) {
    // Un error en el manejador tiene que verse como cualquier excepción sin atrapar.
    napi_value error;
    napi_get_and_clear_last_exception(_env, &error);
    napi_fatal_exception(_env, error);
  }
  napi_close_handle_scope(_env, scope);
}
- (void)dealloc {
  napi_async_destroy(_env, _context);
  napi_delete_reference(_env, _fn);
}
@end

static BarAction MakeAction(napi_env env, napi_value fn) {
  RecortitoCallback *callback = [[RecortitoCallback alloc] initWithEnv:env fn:fn];
  return ^(NSString *itemId) { [callback call:itemId]; };
}

static bool IsFunction(napi_env env, napi_value value) {
  napi_valuetype type;
  return napi_typeof(env, value, &type) == napi_ok && type == napi_function;
}

static napi_value Keep(napi_env env, id bar) {
  int32_t number = nextBar++;
  bars[@(number)] = bar;
  napi_value result;
  napi_create_int32(env, number, &result);
  return result;
}

static napi_value IsSupported(napi_env env, napi_callback_info) {
  bool yes = false;
  if (@available(macOS 26.0, *)) yes = true;
  napi_value result;
  napi_get_boolean(env, yes, &result);
  return result;
}

static napi_value AttachBar(napi_env env, napi_callback_info info) {
  @autoreleasepool {
    size_t argc = 3;
    napi_value argv[3];
    napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
    void *data = nullptr;
    size_t length = 0;
    if (argc < 3 || napi_get_buffer_info(env, argv[0], &data, &length) != napi_ok || length != sizeof(void *) || !IsFunction(env, argv[2]))
      return Fail(env, "attachBar espera (handle, items, onAction)");
    NSArray<NSDictionary *> *items = ReadItems(env, argv[1]);
    if (!items) return Fail(env, "La lista de botones no es válida");
    if (@available(macOS 26.0, *)) {
      NSView *view = (__bridge NSView *)*reinterpret_cast<void **>(data);
      NSView *root = view.window.contentView;
      if (!root) return Fail(env, "La ventana ya no existe");
      RecortitoBar *bar = [[RecortitoBar alloc] initWithItems:items onAction:MakeAction(env, argv[2])];
      [bar attachTo:root];
      return Keep(env, bar);
    }
    return Fail(env, "Liquid Glass necesita macOS 26 o posterior");
  }
}

static napi_value OpenPanel(napi_env env, napi_callback_info info) {
  @autoreleasepool {
    size_t argc = 4;
    napi_value argv[4];
    napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
    double x = 0, y = 0;
    if (argc < 4 || napi_get_value_double(env, argv[0], &x) != napi_ok || napi_get_value_double(env, argv[1], &y) != napi_ok || !IsFunction(env, argv[3]))
      return Fail(env, "openPanel espera (x, y, items, onAction)");
    NSArray<NSDictionary *> *items = ReadItems(env, argv[2]);
    if (!items) return Fail(env, "La lista de botones no es válida");
    if (@available(macOS 26.0, *)) {
      RecortitoBar *bar = [[RecortitoBar alloc] initWithItems:items onAction:MakeAction(env, argv[3])];
      [bar openPanelAtX:x y:y];
      return Keep(env, bar);
    }
    return Fail(env, "Liquid Glass necesita macOS 26 o posterior");
  }
}

static napi_value Update(napi_env env, napi_callback_info info) {
  @autoreleasepool {
    size_t argc = 2;
    napi_value argv[2];
    napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
    int32_t number = 0;
    if (argc < 2 || napi_get_value_int32(env, argv[0], &number) != napi_ok) return Fail(env, "update espera (barra, items)");
    NSArray<NSDictionary *> *items = ReadItems(env, argv[1]);
    if (!items) return Fail(env, "La lista de botones no es válida");
    if (@available(macOS 26.0, *)) [(RecortitoBar *)bars[@(number)] setItems:items];
    return nullptr;
  }
}

static napi_value Close(napi_env env, napi_callback_info info) {
  @autoreleasepool {
    size_t argc = 1;
    napi_value argv[1];
    napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
    int32_t number = 0;
    if (argc < 1 || napi_get_value_int32(env, argv[0], &number) != napi_ok) return Fail(env, "close espera (barra)");
    if (@available(macOS 26.0, *)) [(RecortitoBar *)bars[@(number)] close];
    [bars removeObjectForKey:@(number)];
    return nullptr;
  }
}

static void CloseAll(void *) {
  if (@available(macOS 26.0, *)) {
    for (RecortitoBar *bar in bars.allValues) [bar close];
  }
  [bars removeAllObjects];
}

NAPI_MODULE_INIT() {
  bars = [NSMutableDictionary new];
  napi_add_env_cleanup_hook(env, CloseAll, nullptr);
  const napi_property_descriptor methods[] = {
    { "isSupported", nullptr, IsSupported, nullptr, nullptr, nullptr, napi_enumerable, nullptr },
    { "attachBar", nullptr, AttachBar, nullptr, nullptr, nullptr, napi_enumerable, nullptr },
    { "openPanel", nullptr, OpenPanel, nullptr, nullptr, nullptr, napi_enumerable, nullptr },
    { "update", nullptr, Update, nullptr, nullptr, nullptr, napi_enumerable, nullptr },
    { "close", nullptr, Close, nullptr, nullptr, nullptr, napi_enumerable, nullptr }
  };
  napi_define_properties(env, exports, sizeof(methods) / sizeof(*methods), methods);
  return exports;
}
