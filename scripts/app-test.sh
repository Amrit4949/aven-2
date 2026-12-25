#!/bin/sh
# Linux only: runs the app tests on a screen that is not really there. Without -noreset it starts anew whenever
# its last window closes, and an app that starts in that moment finds no screen.
exec xvfb-run -a -s "-screen 0 1600x1100x24 -noreset" "$@"
