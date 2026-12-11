#import "LynxDeepLinksModule.h"
#import "LynxDeepLinksInbox.h"
#import "LynxDeepLinksInboxNotification.h"

static NSString *const LynxDeepLinksPendingEvent = @"lynxDeepLinksPending";

@implementation LynxDeepLinksModule {
    NSLock *_lifecycleLock;
    __weak LynxContext *_context;
    BOOL _destroyed;
    BOOL _eventScheduled;
}

+ (NSString *)name {
    return @"LynxDeepLinks";
}

+ (NSDictionary<NSString *, NSString *> *)methodLookup {
    return @{
        @"readPending": NSStringFromSelector(@selector(readPending:)),
        @"acknowledge": NSStringFromSelector(@selector(acknowledge:callback:)),
    };
}

- (instancetype)initWithLynxContext:(LynxContext *)context {
    self = [super init];
    if (self) {
        _lifecycleLock = [NSLock new];
        _context = context;
        [NSNotificationCenter.defaultCenter addObserver:self
                                                 selector:@selector(inboxDidEnqueue:)
                                                     name:LynxDeepLinksInboxDidEnqueue
                                                   object:LynxDeepLinksInbox.sharedInbox];
    }
    return self;
}

- (void)destroy {
    [_lifecycleLock lock];
    _destroyed = YES;
    _context = nil;
    [_lifecycleLock unlock];
    [NSNotificationCenter.defaultCenter removeObserver:self];
}

- (void)dealloc {
    [NSNotificationCenter.defaultCenter removeObserver:self];
}

- (void)inboxDidEnqueue:(NSNotification *)notification {
    [_lifecycleLock lock];
    if (_destroyed || _eventScheduled) {
        [_lifecycleLock unlock];
        return;
    }
    _eventScheduled = YES;
    [_lifecycleLock unlock];

    __weak LynxDeepLinksModule *module = self;
    dispatch_async(dispatch_get_main_queue(), ^{
        [module emitPendingEvent];
    });
}

- (void)emitPendingEvent {
    [_lifecycleLock lock];
    _eventScheduled = NO;
    LynxContext *context = _context;
    if (!_destroyed && context && !context.hasLynxViewDestroyed) {
        [context sendGlobalEvent:LynxDeepLinksPendingEvent withParams:@[]];
    }
    [_lifecycleLock unlock];
}

- (void)readPending:(LynxCallbackBlock)callback {
    if (callback == nil) {
        return;
    }
    [_lifecycleLock lock];
    NSDictionary *response = _destroyed ? @{@"error": @"Deep links module is destroyed"}
                                       : @{@"links": [LynxDeepLinksInbox.sharedInbox readPending]};
    [_lifecycleLock unlock];
    callback(response);
}

- (void)acknowledge:(id)deliveryID callback:(LynxCallbackBlock)callback {
    if (callback == nil) {
        return;
    }
    NSString *trimmedID = [deliveryID isKindOfClass:NSString.class]
        ? [deliveryID stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet]
        : nil;

    [_lifecycleLock lock];
    NSDictionary *response = @{};
    if (_destroyed) {
        response = @{@"error": @"Deep links module is destroyed"};
    } else if (trimmedID.length == 0) {
        response = @{@"error": @"Invalid delivery ID"};
    } else {
        [LynxDeepLinksInbox.sharedInbox acknowledge:deliveryID];
    }
    [_lifecycleLock unlock];
    callback(response);
}

@end
