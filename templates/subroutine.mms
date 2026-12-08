% Template: Subroutines — PUSHJ/POP with arguments and nested calls
% subroutine.mms: SumSq(a,b) = a*a + b*b calls Square twice,
% so it must save rJ (its own return address) around the calls.
%
% Expected output:  3*3 + 4*4 = 25

	LOC	Data_Segment
	GREG	@
Label	BYTE	"3*3 + 4*4 = ",0
	LOC	@+20	% digit buffer for PrintDec
NumEnd	BYTE	#a,0	% digits end here, then newline

	LOC	#100
Main	LDA	$255,Label
	TRAP	0,Fputs,StdOut
	SET	$3,3	% first argument  -> callee's $0
	SET	$4,4	% second argument -> callee's $1
	PUSHJ	$2,SumSq	% $2 <- SumSq(3,4)
	SET	$4,$2	% argument for PrintDec
	PUSHJ	$3,PrintDec	% print it (with newline)
	TRAP	0,Halt,0

% Square(x): leaf routine, returns x*x in $0.
Square	MUL	$0,$0,$0
	POP	1,0	% return 1 value: $0

% SumSq(a,b): non-leaf routine, returns a*a + b*b.
SumSq	GET	$2,rJ	% save return address; PUSHJ changes rJ
	SET	$4,$0	% argument a
	PUSHJ	$3,Square	% $3 <- a*a ($0..$2 are preserved)
	SET	$5,$1	% argument b
	PUSHJ	$4,Square	% $4 <- b*b ($0..$3 are preserved)
	ADD	$0,$3,$4	% result goes into $0
	PUT	rJ,$2	% restore return address
	POP	1,0	% return $0 to the caller

% PrintDec(n): print unsigned n in decimal plus a newline.
PrintDec	LDA	$1,NumEnd
	PUT	rD,0	% high half of the dividend
1H	DIVU	$0,$0,10	% $0 <- $0/10, rR <- remainder
	GET	$2,rR
	INCL	$2,'0'
	SUB	$1,$1,1
	STB	$2,$1,0	% store digits right to left
	PBNZ	$0,1B
	SET	$255,$1
	TRAP	0,Fputs,StdOut
	POP	0,0
