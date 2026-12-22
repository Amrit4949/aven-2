#!/bin/sh
# Linux only: runs the app tests on a screen that is not really there.
exec xvfb-run -a -s "-screen 0 1600x1100x24" "$@"
