#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/// A process-owned in-memory queue of links verified by the application.
@interface LynxDeepLinksInbox : NSObject

@property(class, nonatomic, readonly) LynxDeepLinksInbox *sharedInbox;
@property(nonatomic, readonly) NSUInteger droppedCount;

- (instancetype)init NS_UNAVAILABLE;
+ (instancetype)new NS_UNAVAILABLE;

/// Accepts a URL after the host has checked its scheme, host and path.
/// Returns NO and increments droppedCount if the queue is full.
- (BOOL)enqueueURL:(NSURL *)url;

/// Non-destructive FIFO snapshot. IDs are stable until acknowledged.
- (NSArray<NSDictionary<NSString *, NSString *> *> *)readPending;

/// An unknown ID is a no-op, so callers may retry acknowledgement.
- (void)acknowledge:(NSString *)deliveryID;

@end

NS_ASSUME_NONNULL_END
