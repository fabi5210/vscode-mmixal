% Template: Overflow Trip — catch integer overflow in a handler
% exception-handler.mms: enabling the V bit in rA makes a signed
% overflow "trip" to address #20. On entry the hardware has set
%   $255 <- rJ,  rB <- old $255,  rW <- address of next instruction.
% The handler returns with PUT rJ,$255; GET $255,rB; RESUME 0.
%
% Expected output:
%   Computing 2^62 + 2^62 ...
%   Integer overflow trapped!
%   Resumed after the trip.

	LOC	#20	% trip vector for integer overflow (V)
	JMP	OvHandler	% only 16 bytes here, so jump away

	LOC	Data_Segment
	GREG	@
Msg1	BYTE	"Computing 2^62 + 2^62 ...",#a,0
Msg2	BYTE	"Integer overflow trapped!",#a,0
Msg3	BYTE	"Resumed after the trip.",#a,0
savedJ	GREG	0	% handler scratch: keeps rJ

	LOC	#100
Main	LDA	$255,Msg1
	TRAP	0,Fputs,StdOut
	SETL	$1,#4000	% enable bit for V (rA bit 14)
	PUT	rA,$1	% turn on integer overflow trips
	SETH	$2,#4000	% $2 <- 2^62
	ADD	$2,$2,$2	% 2^63 does not fit: overflow trip!
	LDA	$255,Msg3
	TRAP	0,Fputs,StdOut
	TRAP	0,Halt,0

% Overflow trip handler: must preserve all registers except
% the global scratch register savedJ.
OvHandler	SET	savedJ,$255	% $255 holds the old rJ
	LDA	$255,Msg2
	TRAP	0,Fputs,StdOut	% TRAP uses rBB/rWW, not rB/rW
	PUT	rJ,savedJ	% restore rJ
	GET	$255,rB	% restore $255
	RESUME	0	% continue after the ADD
