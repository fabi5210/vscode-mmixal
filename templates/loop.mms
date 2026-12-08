% Template: Counting Loop — print the digits 0 to 9, one per line
% loop.mms: a counting loop with a local label (1H / 1B).
%
% Expected output: the digits 0 .. 9, each on its own line.

	LOC	Data_Segment
	GREG	@
Line	BYTE	"?",#a,0	% one digit (patched), newline, NUL

i	IS	$1	% loop counter
ch	IS	$2	% ASCII character of the digit
t	IS	$3	% temporary for the comparison
Count	IS	10	% number of iterations

	LOC	#100
Main	SET	i,0	% i <- 0
1H	ADD	ch,i,'0'	% ch <- '0' + i
	LDA	$255,Line	% reload: TRAP overwrites $255
	STB	ch,$255,0	% patch the digit into the string
	TRAP	0,Fputs,StdOut	% print "<digit>\n"
	ADD	i,i,1	% i <- i + 1
	CMP	t,i,Count	% t <- sign of (i - Count)
	PBN	t,1B	% repeat while i < Count
	TRAP	0,Halt,0
