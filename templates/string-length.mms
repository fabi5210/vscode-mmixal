% Template: String Length — strlen with an LDBU loop
% string-length.mms: StrLen(s) counts bytes up to the NUL.
%
% Expected output:  Length: 12

	LOC	Data_Segment
	GREG	@
Str	BYTE	"Hello, MMIX!",0	% the string to measure
Label	BYTE	"Length: ",0
	LOC	@+20	% digit buffer for PrintDec
NumEnd	BYTE	#a,0

	LOC	#100
Main	LDA	$3,Str	% argument: address of the string
	PUSHJ	$2,StrLen	% $2 <- StrLen(Str)
	LDA	$255,Label
	TRAP	0,Fputs,StdOut
	SET	$4,$2
	PUSHJ	$3,PrintDec
	TRAP	0,Halt,0

% StrLen(s): return the number of bytes before the NUL.
s	IS	$0	% argument; becomes the result
p	IS	$1	% scanning pointer
c	IS	$2	% current byte
StrLen	SET	p,s	% start at the first byte
1H	LDBU	c,p,0	% c <- unsigned byte at p
	ADD	p,p,1
	PBNZ	c,1B	% continue until the NUL
	SUB	s,p,s	% p is one past the NUL ...
	SUB	s,s,1	% ... so length = p - s - 1
	POP	1,0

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
