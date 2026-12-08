% Template: Fibonacci — print the first Fibonacci numbers
% fibonacci.mms: iterates (a,b) <- (b,a+b) and prints each a.
%
% Expected output:  0 1 1 2 3 5 8 13 21 34 55 89 144 233 377

Count	IS	15	% how many numbers to print

	LOC	Data_Segment
	GREG	@
Space	BYTE	" ",0
NewLine	BYTE	#a,0
	LOC	@+20	% digit buffer for PrintDec
NumEnd	BYTE	0

a	IS	$1	% F(i)
b	IS	$2	% F(i+1)
i	IS	$3	% numbers still to print
t	IS	$4	% temporary

	LOC	#100
Main	SET	a,0
	SET	b,1
	SET	i,Count
	JMP	2F	% no separator before the first one
1H	LDA	$255,Space
	TRAP	0,Fputs,StdOut
2H	SET	$6,a	% argument for PrintDec
	PUSHJ	$5,PrintDec	% print a ($1..$4 are preserved)
	ADD	t,a,b	% t <- a + b
	SET	a,b	% a <- b
	SET	b,t	% b <- t
	SUB	i,i,1
	PBP	i,1B	% more to print?
	LDA	$255,NewLine
	TRAP	0,Fputs,StdOut
	TRAP	0,Halt,0

% PrintDec(n): print unsigned n in decimal (no newline).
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
