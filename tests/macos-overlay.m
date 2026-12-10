#import <AppKit/AppKit.h>
#include <stdbool.h>
#include <stdio.h>

extern bool set_pet_overlay(NSWindow *, bool);
extern bool pet_is_main_thread(void);
void pet_dock_settings(void) {}
void pet_dock_show(void) {}
void pet_dock_disable_pass_through(void) {}
void pet_dock_reset(void) {}

// Simulate a real AppKit validation exception at the setter, including partial mutation.
@interface RejectingOverlayWindow : NSWindow
@property bool rejectOverlay;
@end
@implementation RejectingOverlayWindow
- (void)setCollectionBehavior:(NSWindowCollectionBehavior)behavior {
    [super setCollectionBehavior:behavior];
    if (self.rejectOverlay && (behavior & NSWindowCollectionBehaviorFullScreenAuxiliary)) {
        [NSException raise:NSInvalidArgumentException format:@"test rejected fullscreen behavior"];
    }
}
@end

#define CHECK(test) do { if (!(test)) { fprintf(stderr, "FAIL line %d: %s\n", __LINE__, #test); return 1; } } while (0)

int main(void) {
    @autoreleasepool {
        [NSApplication sharedApplication];
        CHECK(pet_is_main_thread());
        for (NSNumber *style in @[@(NSWindowStyleMaskBorderless), @(NSWindowStyleMaskTitled | NSWindowStyleMaskResizable)]) {
            NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 336, 280)
                styleMask:style.unsignedIntegerValue backing:NSBackingStoreBuffered defer:NO];
            // MoveToActiveSpace conflicts with CanJoinAllSpaces; preserve it on disable.
            window.collectionBehavior = NSWindowCollectionBehaviorMoveToActiveSpace | NSWindowCollectionBehaviorFullScreenNone;
            NSWindowCollectionBehavior original = window.collectionBehavior;
            for (int i=0; i<30; i++) {
                CHECK(set_pet_overlay(window, true));
                CHECK(set_pet_overlay(window, true));
                CHECK(window.collectionBehavior & NSWindowCollectionBehaviorFullScreenAuxiliary);
                CHECK(window.collectionBehavior & NSWindowCollectionBehaviorCanJoinAllSpaces);
                CHECK(!(window.collectionBehavior & NSWindowCollectionBehaviorMoveToActiveSpace));
                CHECK(set_pet_overlay(window, false));
                CHECK(window.collectionBehavior == original);
            }
        }
        puts("PASS repeated fullscreen enable/disable restores both window styles");

        RejectingOverlayWindow *rejecting = [[RejectingOverlayWindow alloc] initWithContentRect:NSMakeRect(0, 0, 336, 280)
            styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
        NSWindowCollectionBehavior original = rejecting.collectionBehavior;
        rejecting.rejectOverlay = true;
        CHECK(!set_pet_overlay(rejecting, true));
        CHECK(rejecting.collectionBehavior == original);
        rejecting.rejectOverlay = false;
        CHECK(set_pet_overlay(rejecting, true));
        CHECK(set_pet_overlay(rejecting, false));
        CHECK(rejecting.collectionBehavior == original);
        puts("PASS native exception returns failure and rolls back without terminating");

        dispatch_semaphore_t done = dispatch_semaphore_create(0);
        __block bool rejected = false;
        dispatch_async(dispatch_get_global_queue(QOS_CLASS_DEFAULT, 0), ^{
            rejected = !pet_is_main_thread() && !set_pet_overlay(rejecting, true);
            dispatch_semaphore_signal(done);
        });
        CHECK(dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, 5*NSEC_PER_SEC)) == 0);
        CHECK(rejected);
        CHECK(!set_pet_overlay(nil, true));
        puts("PASS off-main-thread and missing-window calls reject safely");
    }
    return 0;
}
