% Template: Array Sum — add up an OCTA array and print the total
% array-sum.mms: walks the array backwards with a byte offset,
% the usual MMIX idiom (one register is both index and counter).
%
% Expected output:  Sum = 39

N	IS	10	% number of elements

	LOC	Data_Segment
	GREG	@
Array	OCTA	3,1,4,1,5,9,2,6,5,3	% N octabytes (8 bytes each)
Label	BYTE	"Sum = ",0
	LOC	@+20	% digit buffer for PrintDec
NumEnd	BYTE	#a,0

base	IS	$1	% address of Array
k	IS	$2	% byte offset of the current element
sum	IS	$3	% running total
x	IS	$4	% current element

	LOC	#100
Main	LDA	base,Array
	SET	k,N*8	% offset just past the last element
	SET	sum,0
1H	SUB	k,k,8	% step back one octabyte
	LDO	x,base,k	% x <- Array[k/8]
	ADD	sum,sum,x
	PBP	k,1B	% loop until offset 0 was handled
	LDA	$255,Label
	TRAP	0,Fputs,StdOut
	SET	$6,sum	% argument for PrintDec
	PUSHJ	$5,PrintDec
	TRAP	0,Halt,0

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
