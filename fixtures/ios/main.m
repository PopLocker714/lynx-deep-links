#import <Lynx/LynxConfig.h>
#import <Lynx/LynxLoadMeta.h>
#import <Lynx/LynxView.h>
#import <LynxDeepLinks/LynxDeepLinksInbox.h>
#import <LynxDeepLinks/LynxDeepLinksModule.h>
#import <UIKit/UIKit.h>
#import <os/log.h>

static BOOL IsSupportedLink(NSURL *url) {
    NSURLComponents *parts = [NSURLComponents componentsWithURL:url resolvingAgainstBaseURL:NO];
    NSString *scheme = parts.scheme.lowercaseString;
    NSString *host = parts.percentEncodedHost.lowercaseString;
    NSString *httpsHost = [[NSBundle.mainBundle objectForInfoDictionaryKey:@"DeepLinksQAHost"] lowercaseString];
    BOOL matchesCustom = [scheme isEqualToString:@"lynxlinkqa"] && [host isEqualToString:@"open"];
    BOOL matchesHTTPS = [scheme isEqualToString:@"https"] && [host isEqualToString:httpsHost];
    if ((!matchesCustom && !matchesHTTPS) || parts.user || parts.password || parts.port) {
        return NO;
    }

    NSString *path = parts.percentEncodedPath;
    return path && [path rangeOfString:@"\\A/link/[A-Za-z0-9_-]+\\z"
                                options:NSRegularExpressionSearch].location != NSNotFound;
}

static void ReceiveLink(NSURL *url) {
    if (!IsSupportedLink(url)) {
        os_log_info(OS_LOG_DEFAULT, "Deep Links QA: rejected link");
        return;
    }
    if (![LynxDeepLinksInbox.sharedInbox enqueueURL:url]) {
        os_log_info(OS_LOG_DEFAULT, "Deep Links QA: inbox full");
    }
}

@interface DeepLinksQAViewController : UIViewController
@property(nonatomic, strong) LynxView *lynxView;
@property(nonatomic, strong) UILabel *missingBundleLabel;
@end

@implementation DeepLinksQAViewController

- (void)viewDidLoad {
    [super viewDidLoad];
    self.view.backgroundColor = UIColor.systemBackgroundColor;
}

- (void)viewDidLayoutSubviews {
    [super viewDidLayoutSubviews];
    CGRect viewport = self.view.safeAreaLayoutGuide.layoutFrame;
    if (CGRectIsEmpty(viewport)) {
        return;
    }
    if (self.lynxView) {
        self.lynxView.frame = viewport;
        self.lynxView.preferredLayoutWidth = viewport.size.width;
        self.lynxView.preferredLayoutHeight = viewport.size.height;
        return;
    }
    if (self.missingBundleLabel) {
        self.missingBundleLabel.frame = viewport;
        return;
    }

    NSURL *bundleURL = [NSBundle.mainBundle URLForResource:@"deep-links.lynx" withExtension:@"bundle"];
    NSData *bundleData = bundleURL ? [NSData dataWithContentsOfURL:bundleURL] : nil;
    if (bundleData.length == 0) {
        UILabel *label = [[UILabel alloc] initWithFrame:viewport];
        label.text = @"Deep Links QA bundle is missing.";
        label.textAlignment = NSTextAlignmentCenter;
        self.missingBundleLabel = label;
        [self.view addSubview:label];
        return;
    }

    LynxConfig *config = [[LynxConfig alloc] initWithProvider:nil];
    [config registerModule:LynxDeepLinksModule.class];
    LynxView *lynxView = [[LynxView alloc] initWithBuilderBlock:^(LynxViewBuilder *builder) {
        builder.config = config;
        builder.screenSize = viewport.size;
    }];
    lynxView.frame = viewport;
    lynxView.layoutWidthMode = LynxViewSizeModeExact;
    lynxView.layoutHeightMode = LynxViewSizeModeExact;
    lynxView.preferredLayoutWidth = viewport.size.width;
    lynxView.preferredLayoutHeight = viewport.size.height;
    self.lynxView = lynxView;
    [self.view addSubview:lynxView];

    LynxLoadMeta *loadMeta = [LynxLoadMeta new];
    loadMeta.binaryData = bundleData;
    loadMeta.url = bundleURL.absoluteString;
    [lynxView loadTemplate:loadMeta];
}

@end

@interface DeepLinksQASceneDelegate : UIResponder <UIWindowSceneDelegate>
@property(nonatomic, strong) UIWindow *window;
@end

@implementation DeepLinksQASceneDelegate

- (void)scene:(UIScene *)scene
    willConnectToSession:(UISceneSession *)session
    options:(UISceneConnectionOptions *)connectionOptions {
    if (![scene isKindOfClass:UIWindowScene.class]) {
        return;
    }
    for (UIOpenURLContext *context in connectionOptions.URLContexts) {
        ReceiveLink(context.URL);
    }
    for (NSUserActivity *activity in connectionOptions.userActivities) {
        [self scene:scene continueUserActivity:activity];
    }
    self.window = [[UIWindow alloc] initWithWindowScene:(UIWindowScene *)scene];
    self.window.rootViewController = [DeepLinksQAViewController new];
    [self.window makeKeyAndVisible];
}

- (void)scene:(UIScene *)scene openURLContexts:(NSSet<UIOpenURLContext *> *)contexts {
    for (UIOpenURLContext *context in contexts) {
        ReceiveLink(context.URL);
    }
}

- (void)scene:(UIScene *)scene continueUserActivity:(NSUserActivity *)activity {
    NSURL *url = activity.webpageURL;
    if ([activity.activityType isEqualToString:NSUserActivityTypeBrowsingWeb] && url) {
        ReceiveLink(url);
    }
}

@end

@interface DeepLinksQAAppDelegate : UIResponder <UIApplicationDelegate>
@end

@implementation DeepLinksQAAppDelegate
@end

int main(int argc, char *argv[]) {
    @autoreleasepool {
        return UIApplicationMain(argc, argv, nil, NSStringFromClass(DeepLinksQAAppDelegate.class));
    }
}
