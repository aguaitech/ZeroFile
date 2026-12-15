#import <Cocoa/Cocoa.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#include <node_api.h>
#include <string>

static napi_env environment;
static napi_ref callback;
static NSMutableDictionary *pending;

static NSString *stringValue(napi_env env, napi_value v) {
    size_t count=0;
    napi_get_value_string_utf8(env,v,nullptr,0,&count);
    std::string utf8(count,'\0');
    napi_get_value_string_utf8(env,v,utf8.data(),count+1,&count);
    return [NSString stringWithUTF8String:utf8.c_str()];
}
static void notify(NSString *token, NSString *path) {
    napi_handle_scope scope;
    napi_open_handle_scope(environment,&scope);
    napi_value fn, global, args[2];
    napi_get_reference_value(environment,callback,&fn);
    napi_get_global(environment,&global);
    napi_create_string_utf8(environment,token.UTF8String,NAPI_AUTO_LENGTH,&args[0]);
    napi_create_string_utf8(environment,path.UTF8String,NAPI_AUTO_LENGTH,&args[1]);
    napi_make_callback(environment,nullptr,global,fn,2,args,nullptr);
    napi_close_handle_scope(environment,scope);
}

@interface ZFDrag : NSObject <NSFilePromiseProviderDelegate,NSDraggingSource>
@property(copy) NSString *name;
@property(copy) NSString *token;
@property(copy) NSArray<NSString *> *sessionTokens;
@end
@implementation ZFDrag
- (NSDragOperation)draggingSession:(NSDraggingSession *)session sourceOperationMaskForDraggingContext:(NSDraggingContext)ctx {
    return NSDragOperationCopy;
}
- (void)draggingSession:(NSDraggingSession *)session endedAtPoint:(NSPoint)point operation:(NSDragOperation)operation {
    if (operation == NSDragOperationNone) {
        for (NSString *token in self.sessionTokens) notify(token, @"");
    }
}
- (NSString *)filePromiseProvider:(NSFilePromiseProvider *)provider fileNameForType:(NSString *)type {
    return self.name;
}
- (NSOperationQueue *)operationQueueForFilePromiseProvider:(NSFilePromiseProvider *)provider {
    return NSOperationQueue.mainQueue;
}
- (void)filePromiseProvider:(NSFilePromiseProvider *)provider writePromiseToURL:(NSURL *)url completionHandler:(void (^)(NSError *))completion {
    pending[self.token]=[completion copy];
    notify(self.token,url.path);
}
@end

// One provider per selected item lets the receiver choose each final filename.
static NSArray<NSFilePromiseProvider *> *filePromises(napi_env env, napi_value entries, napi_value fn) {
    uint32_t length=0;
    if (napi_get_array_length(env,entries,&length)!=napi_ok || !length) {
        napi_throw_error(env,"ZF_DRAG_EMPTY","No items to drag");
        return nullptr;
    }
    if (!callback) {
        environment=env;
        napi_create_reference(env,fn,1,&callback);
        pending=[NSMutableDictionary new];
    }
    NSMutableArray *items=[NSMutableArray arrayWithCapacity:length];
    NSMutableArray *tokens=[NSMutableArray arrayWithCapacity:length];
    ZFDrag *source=nil;
    for (uint32_t i=0;i<length;i++) {
        napi_value entry, token, name, directory;
        napi_get_element(env,entries,i,&entry);
        napi_get_named_property(env,entry,"token",&token);
        napi_get_named_property(env,entry,"name",&name);
        napi_get_named_property(env,entry,"directory",&directory);
        ZFDrag *drag=[ZFDrag new];
        drag.token=stringValue(env,token);
        drag.name=stringValue(env,name);
        if (!source) source=drag;
        [tokens addObject:drag.token];
        bool folder=false;
        napi_get_value_bool(env,directory,&folder);
        UTType *type=folder ? UTTypeFolder : ([UTType typeWithFilenameExtension:drag.name.pathExtension] ?: UTTypeData);
        NSFilePromiseProvider *promise=[[NSFilePromiseProvider alloc] initWithFileType:type.identifier delegate:drag];
        promise.userInfo=drag;
        [items addObject:promise];
    }
    source.sessionTokens=tokens;
    return items;
}

static napi_value finish(napi_env env,napi_callback_info info){
    size_t count=2;
    napi_value args[2];
    napi_get_cb_info(env,info,&count,args,nullptr,nullptr);
    NSString *key=stringValue(env,args[0]);
    NSString *message=stringValue(env,args[1]);
    void (^done)(NSError *)=pending[key];
    [pending removeObjectForKey:key];
    if(done)done(message.length?[NSError errorWithDomain:@"ZeroFile" code:1 userInfo:@{NSLocalizedDescriptionKey:message}]:nil);
    return nullptr;
}
