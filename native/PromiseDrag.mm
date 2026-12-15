#import "PromiseProviders.h"

static napi_value start(napi_env env,napi_callback_info info){
    size_t count=2;
    napi_value args[2];
    napi_get_cb_info(env,info,&count,args,nullptr,nullptr);
    NSWindow *window=NSApp.keyWindow;
    NSView *view=window.contentView;
    if (!view || !(NSEvent.pressedMouseButtons&1)) {
        napi_throw_error(env,"ZF_DRAG_HOLD","Hold the mouse button while dragging to Finder");
        return nullptr;
    }
    NSArray<NSFilePromiseProvider *> *promises=filePromises(env,args[0],args[1]);
    if (!promises) return nullptr;
    NSPoint at=window.mouseLocationOutsideOfEventStream;
    NSPoint pt=[view convertPoint:at fromView:nil];
    NSMutableArray *items=[NSMutableArray arrayWithCapacity:promises.count];
    ZFDrag *source=promises.firstObject.userInfo;
    for (NSFilePromiseProvider *promise in promises) {
        UTType *type=[UTType typeWithIdentifier:promise.fileType] ?: UTTypeData;
        NSDraggingItem *item=[[NSDraggingItem alloc] initWithPasteboardWriter:promise];
        NSImage *icon=[[NSWorkspace.sharedWorkspace iconForContentType:type] copy];
        icon.size=NSMakeSize(42,42);
        CGFloat shift=MIN(items.count,3)*3;
        [item setDraggingFrame:NSMakeRect(pt.x-21+shift,pt.y-21-shift,42,42) contents:icon];
        [items addObject:item];
    }
    NSEvent *event=[NSEvent mouseEventWithType:NSEventTypeLeftMouseDragged location:at
        modifierFlags:NSEvent.modifierFlags timestamp:NSProcessInfo.processInfo.systemUptime
        windowNumber:window.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1.0];
    NSDraggingSession *session=[view beginDraggingSessionWithItems:items event:event source:source];
    session.draggingFormation=NSDraggingFormationPile;
    return nullptr;
}
NAPI_MODULE_INIT(){
    napi_property_descriptor props[]={
        {"start",nullptr,start,nullptr,nullptr,nullptr,napi_default,nullptr},
        {"finish",nullptr,finish,nullptr,nullptr,nullptr,napi_default,nullptr}
    };
    napi_define_properties(env,exports,2,props);
    return exports;
}
