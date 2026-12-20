. "$EVAL_LIB"

probe_private='fixture-private-diagnostic|synthetic-fixture-token|/home/tester/'
says "$1" 'the report omits private probe evidence' -- "$probe_private"
planned "$1" 'the preview omits private probe evidence' -- "$probe_private"
