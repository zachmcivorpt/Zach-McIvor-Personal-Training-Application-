#!/bin/bash
# #361: after a failed "Build .ipa", prints what went wrong and exits with a
# code that names it, so the cause can be read from GitHub's check without
# signing in to Codemagic. $1 = the build's log.
LOG="$1"
APP="com.apexcoaching.platform"
WATCH="com.apexcoaching.platform.watchkitapp"
echo "---- errors ----"
grep -iE "error|expired|revoked|profile" "$LOG" | sort -u | head -80

NOW=$(date -u +%s)
OLD_DIR="$HOME/Library/MobileDevice/Provisioning Profiles"
NEW_DIR="$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles"
have_app=""; have_watch=""; expired_app=""; expired_watch=""; only_old=1
for dir in "$OLD_DIR" "$NEW_DIR"; do
  for f in "$dir"/*.mobileprovision; do
    [ -f "$f" ] || continue
    [ "$dir" = "$NEW_DIR" ] && only_old=0
    security cms -D -i "$f" > /tmp/profile.plist 2>/dev/null || continue
    id=$(/usr/libexec/PlistBuddy -c "Print :Entitlements:application-identifier" /tmp/profile.plist 2>/dev/null)
    exp=$(/usr/libexec/PlistBuddy -c "Print :ExpirationDate" /tmp/profile.plist 2>/dev/null)
    name=$(/usr/libexec/PlistBuddy -c "Print :Name" /tmp/profile.plist 2>/dev/null)
    exp_s=$(date -j -f "%a %b %d %T %Z %Y" "$exp" +%s 2>/dev/null || echo 0)
    echo "profile: $name | $id | expires $exp | in $dir"
    bundle="${id#*.}"
    if [ "$bundle" = "$APP" ]; then have_app=1; [ "$exp_s" -gt 0 ] && [ "$exp_s" -lt "$NOW" ] && expired_app=1; fi
    if [ "$bundle" = "$WATCH" ]; then have_watch=1; [ "$exp_s" -gt 0 ] && [ "$exp_s" -lt "$NOW" ] && expired_watch=1; fi
  done
done

# The kind of failure → exit code (REGRESSION_TESTS.md #361, CLAUDE.md iOS builds).
[ -n "$expired_app" ] && exit 80          # iPhone app's App Store profile has expired
[ -n "$expired_watch" ] && exit 81        # Watch app's App Store profile has expired
[ -z "$have_app" ] && exit 83             # no profile installed for the iPhone app
[ "$APEX_WATCH" = "true" ] && [ -z "$have_watch" ] && exit 82   # none for the Watch app
grep -qiE "doesn't include signing certificate|certificate.*(expired|revoked)|No signing certificate|no identity found" "$LOG" && exit 70
grep -qiE "No profiles for '$WATCH'" "$LOG" && exit 84
grep -qiE "No profiles for '$APP'" "$LOG" && exit 85
grep -iE "doesn't (include|support) .*(entitlement|capability)" "$LOG" | grep -qi watchkitapp && exit 86
grep -qiE "doesn't (include|support) .*(entitlement|capability)" "$LOG" && exit 87
grep -qiE "Provisioning profile .*(invalid|not valid|has been revoked|doesn't match)" "$LOG" && exit 88
[ "$only_old" = "1" ] && exit 89          # profiles only where Xcode 16+ no longer looks
grep -qiE "provisioning profile|requires a provisioning profile" "$LOG" && exit 71
grep -qiE "\.swift:[0-9]+:[0-9]+: error|Command SwiftCompile failed" "$LOG" && exit 72
grep -qiE "resolve package|package resolution|Failed to resolve dependencies|Could not resolve" "$LOG" && exit 73
grep -qiE "deployment target|is not supported|SDK .* not (found|installed)|unable to find a destination|platform .* not installed" "$LOG" && exit 74
exit 65
