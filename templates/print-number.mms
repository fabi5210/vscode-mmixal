% Template: Print Number — print an unsigned octa in decimal
% print-number.mms: convert a 64-bit unsigned value to text.
%
% Expected output:
%   0
%   12345
%   18446744073709551615

	LOC	Data_Segment
	GREG	@
	LOC	@+20	% room for up to 20 decimal digits
NumEnd	BYTE	0	% digits are stored backwards up to here
NewLine	BYTE	#a,0

	LOC	#100
Main	SET	$3,0	% argument for PrintDec
	PUSHJ	$2,PrintDec	% print 0
	PUSHJ	$2,PrintNL
	SET	$3,12345
	PUSHJ	$2,PrintDec	% print 12345
	PUSHJ	$2,PrintNL
	NEG	$3,0,1	% $3 <- -1 = 2^64 - 1
	PUSHJ	$2,PrintDec	% print the largest octa
	PUSHJ	$2,PrintNL
	TRAP	0,Halt,0

% PrintDec(n): write n (unsigned) in decimal to StdOut.
% Leaf routine: no PUSHJ inside, so rJ needs no saving.
n	IS	$0	% argument: value to print
p	IS	$1	% pointer into the digit buffer
d	IS	$2	% current digit
PrintDec	LDA	p,NumEnd	% start just after the last digit
	PUT	rD,0	% DIVU divides the 128-bit (rD,n)
1H	DIVU	n,n,10	% n <- n/10, rR <- n mod 10
	GET	d,rR	% d <- remainder
	INCL	d,'0'	% convert to ASCII
	SUB	p,p,1	% move one position left
	STB	d,p,0	% store the digit
	PBNZ	n,1B	% loop until no digits remain
	SET	$255,p	% $255 <- first digit
	TRAP	0,Fputs,StdOut
	POP	0,0	% no return value

% PrintNL: write a newline.
PrintNL	LDA	$255,NewLine
	TRAP	0,Fputs,StdOut
	POP	0,0
