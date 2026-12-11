#import "LynxDeepLinksInbox.h"
#import "LynxDeepLinksInboxNotification.h"

NSNotificationName const LynxDeepLinksInboxDidEnqueue = @"LynxDeepLinksInboxDidEnqueue";
static const NSUInteger LynxDeepLinksCapacity = 32;

@implementation LynxDeepLinksInbox {
    NSLock *_lock;
    NSMutableArray<NSDictionary<NSString *, NSString *> *> *_pending;
    NSUInteger _droppedCount;
}

+ (LynxDeepLinksInbox *)sharedInbox {
    static LynxDeepLinksInbox *inbox;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        inbox = [[LynxDeepLinksInbox alloc] initPrivate];
    });
    return inbox;
}

- (instancetype)initPrivate {
    self = [super init];
    if (self) {
        _lock = [NSLock new];
        _pending = [NSMutableArray arrayWithCapacity:LynxDeepLinksCapacity];
    }
    return self;
}

- (BOOL)enqueueURL:(NSURL *)url {
    NSString *absoluteURL = url.absoluteString;
    if (absoluteURL.length == 0) {
        return NO;
    }

    [_lock lock];
    BOOL accepted = _pending.count < LynxDeepLinksCapacity;
    if (accepted) {
        [_pending addObject:@{@"id": NSUUID.UUID.UUIDString, @"url": absoluteURL}];
    } else {
        _droppedCount += 1;
    }
    [_lock unlock];

    // Wake a consumer that previously stopped on an error, even when full.
    [NSNotificationCenter.defaultCenter postNotificationName:LynxDeepLinksInboxDidEnqueue object:self];
    return accepted;
}

- (NSArray<NSDictionary<NSString *, NSString *> *> *)readPending {
    [_lock lock];
    NSArray *snapshot = [_pending copy];
    [_lock unlock];
    return snapshot;
}

- (void)acknowledge:(NSString *)deliveryID {
    [_lock lock];
    NSUInteger index = [_pending indexOfObjectPassingTest:^BOOL(NSDictionary<NSString *, NSString *> *delivery,
                                                               NSUInteger index, BOOL *stop) {
        return [delivery[@"id"] isEqualToString:deliveryID];
    }];
    if (index != NSNotFound) {
        [_pending removeObjectAtIndex:index];
    }
    [_lock unlock];
}

- (NSUInteger)droppedCount {
    [_lock lock];
    NSUInteger count = _droppedCount;
    [_lock unlock];
    return count;
}

@end
