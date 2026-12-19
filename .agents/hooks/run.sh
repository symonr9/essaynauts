#!/bin/sh
# Run the shared assistant hook with the first suitable Python.

event=$1
input=$(cat)

# Skip Python for the many shell commands that cannot commit or push.
if [ "$event" = pre-tool ]; then
    case $input in
        *commit*|*push*) ;;
        *) exit 0 ;;
    esac
fi

check_python='import sys; sys.exit(sys.version_info < (3, 10))'
for python in python3 python 'py -3'; do
    # Word splitting is intended for "py -3".
    if $python -I -c "$check_python" </dev/null >/dev/null 2>&1; then
        printf '%s' "$input" | $python -I -B .agents/hooks/agent_hooks.py "$event"
        exit $?
    fi
done

if [ "$event" = session-start ]; then
    printf '%s\n' 'Essaynauts hooks and the commit guard need Python 3.10 or later. Tell the user before committing.'
fi
exit 0
