// Exercise the actual AppKit providers without a physical mouse drag. The
// receiver requests each promised URL just as a destination app would.
#import "../native/PromiseProviders.h"
static napi_value receive(napi_env env, napi_callback_info info) {
    size_t count=3;
    napi_value args[3];
    napi_get_cb_info(env,info,&count,args,nullptr,nullptr);
    NSArray *providers=filePromises(env,args[0],args[1]);
    NSURL *dir=[NSURL fileURLWithPath:stringValue(env,args[2]) isDirectory:YES];
    for (NSFilePromiseProvider *provider in providers) {
        id<NSFilePromiseProviderDelegate> delegate=provider.delegate;
        NSString *name=[delegate filePromiseProvider:provider fileNameForType:provider.fileType];
        [delegate filePromiseProvider:provider
                   writePromiseToURL:[dir URLByAppendingPathComponent:name]
                   completionHandler:^(NSError *error) { NSCAssert(!error,@"%@",error); }];
    }
    return nullptr;
}
NAPI_MODULE_INIT(){
    napi_property_descriptor properties[]={
        {"receive",nullptr,receive,nullptr,nullptr,nullptr,napi_default,nullptr},
        {"finish",nullptr,finish,nullptr,nullptr,nullptr,napi_default,nullptr}
    };
    napi_define_properties(env,exports,2,properties);
    return exports;
}
