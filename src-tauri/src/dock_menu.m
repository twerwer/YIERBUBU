#import <AppKit/AppKit.h>
#import <objc/runtime.h>
#include <stdbool.h>

extern void pet_dock_settings(void);
extern void pet_dock_show(void);
extern void pet_dock_disable_pass_through(void);
extern void pet_dock_reset(void);

@interface PetDockActions : NSObject
+ (void)openSettings:(id)sender;
+ (void)showPet:(id)sender;
+ (void)disablePassThrough:(id)sender;
+ (void)resetPosition:(id)sender;
@end

@implementation PetDockActions
+ (void)openSettings:(id)sender { (void)sender; pet_dock_settings(); }
+ (void)showPet:(id)sender { (void)sender; pet_dock_show(); }
+ (void)disablePassThrough:(id)sender { (void)sender; pet_dock_disable_pass_through(); }
+ (void)resetPosition:(id)sender { (void)sender; pet_dock_reset(); }
@end

// AppKit asks its existing application delegate for this menu on the main thread.
static NSMenu *petDockMenu(id delegate, SEL command, NSApplication *app) {
    (void)delegate;
    (void)command;
    (void)app;
    NSMenu *menu = [[NSMenu alloc] initWithTitle:@""];
    [menu addItemWithTitle:@"设置…" action:@selector(openSettings:) keyEquivalent:@""].target = PetDockActions.class;
    [menu addItem:[NSMenuItem separatorItem]];
    [menu addItemWithTitle:@"显示桌宠" action:@selector(showPet:) keyEquivalent:@""].target = PetDockActions.class;
    [menu addItemWithTitle:@"关闭鼠标穿透" action:@selector(disablePassThrough:) keyEquivalent:@""].target = PetDockActions.class;
    [menu addItemWithTitle:@"重置位置" action:@selector(resetPosition:) keyEquivalent:@""].target = PetDockActions.class;
    return menu;
}

bool install_pet_dock_menu(void) {
    id delegate = NSApp.delegate;
    if (!delegate || [delegate respondsToSelector:@selector(applicationDockMenu:)]) return false;
    return class_addMethod([delegate class], @selector(applicationDockMenu:), (IMP)petDockMenu, "@@:@");
}

bool pet_is_main_thread(void) {
    return NSThread.isMainThread;
}

static char overlayOriginalBehaviorKey;

bool set_pet_overlay(NSWindow *window, bool enabled) {
    // Never let an AppKit exception unwind through Rust's extern "C" boundary.
    if (!NSThread.isMainThread || !window) return false;
    @try {
        NSNumber *original = objc_getAssociatedObject(window, &overlayOriginalBehaviorKey);
        if (!enabled) {
            if (original) {
                window.collectionBehavior = original.unsignedIntegerValue;
                objc_setAssociatedObject(window, &overlayOriginalBehaviorKey, nil, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
            }
            return true;
        }
        NSWindowCollectionBehavior previous = window.collectionBehavior;
        NSWindowCollectionBehavior behavior = previous;
        behavior &= ~(NSWindowCollectionBehaviorFullScreenPrimary |
                      NSWindowCollectionBehaviorFullScreenNone |
                      NSWindowCollectionBehaviorFullScreenAllowsTiling |
                      NSWindowCollectionBehaviorMoveToActiveSpace);
        behavior |= NSWindowCollectionBehaviorFullScreenAuxiliary |
                    NSWindowCollectionBehaviorCanJoinAllSpaces;
        // Use Foundation's runtime check rather than Clang's availability helper:
        // Rust's cross-architecture linker does not automatically link that helper.
        if ([NSProcessInfo.processInfo isOperatingSystemAtLeastVersion:(NSOperatingSystemVersion){13, 0, 0}]) {
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wunguarded-availability-new"
            behavior &= ~(NSWindowCollectionBehaviorPrimary | NSWindowCollectionBehaviorAuxiliary);
            behavior |= NSWindowCollectionBehaviorCanJoinAllApplications;
#pragma clang diagnostic pop
        }
        @try {
            window.collectionBehavior = behavior;
        } @catch (NSException *exception) {
            // A rejected setter can have changed part of the window state.
            @try { window.collectionBehavior = previous; } @catch (NSException *ignored) { (void)ignored; }
            @throw exception;
        }
        if (!original) {
            objc_setAssociatedObject(window, &overlayOriginalBehaviorKey, @(previous), OBJC_ASSOCIATION_RETAIN_NONATOMIC);
        }
        return true;
    } @catch (NSException *exception) {
        NSLog(@"Desktop pet fullscreen overlay rejected: %@: %@", exception.name, exception.reason);
        return false;
    }
}
