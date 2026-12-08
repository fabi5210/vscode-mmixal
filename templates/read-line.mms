% Template: Read Line — read a line from StdIn with Fgets and echo it
% read-line.mms: Fgets takes $255 = address of an OCTA pair
% (buffer address, buffer size). It reads at most size-1 bytes,
% stops after a newline, and appends a NUL byte. It returns the
% number of bytes read in $255, or a negative value on EOF/error.
%
% Try:  echo "hi there" | mmix read-line
% Expected output:  Type a line: You typed: hi there

BufSize	IS	80

	LOC	Data_Segment
	GREG	@
Prompt	BYTE	"Type a line: ",0
Echo	BYTE	"You typed: ",0
NoInput	BYTE	"(no input)",#a,0
	LOC	(@+7)&-8	% align to an octabyte boundary
Args	OCTA	Buffer,BufSize	% argument block for Fgets
Buffer	LOC	@+BufSize	% the input buffer itself

	LOC	#100
Main	LDA	$255,Prompt
	TRAP	0,Fputs,StdOut	% show the prompt
	LDA	$255,Args	% $255 <- address of (Buffer,BufSize)
	TRAP	0,Fgets,StdIn	% read one line
	BN	$255,1F	% negative result: EOF or error
	LDA	$255,Echo
	TRAP	0,Fputs,StdOut
	LDA	$255,Buffer	% the line still ends with its newline
	TRAP	0,Fputs,StdOut
	JMP	2F
1H	LDA	$255,NoInput
	TRAP	0,Fputs,StdOut
2H	TRAP	0,Halt,0
