% Template: Hello World — print a greeting and exit
% hello.mms: the classic first MMIX program.
%
% Assemble and run:  mmixal hello.mms && mmix hello

% ---- data segment -------------------------------------------------
	LOC	Data_Segment	% data lives at #2000000000000000
	GREG	@	% base register so LDA can reach the data
Text	BYTE	"Hello, world!",#a,0	% string, newline, NUL terminator

% ---- text segment -------------------------------------------------
	LOC	#100	% code conventionally starts at #100
Main	LDA	$255,Text	% $255 <- address of the string
	TRAP	0,Fputs,StdOut	% write it to standard output
	TRAP	0,Halt,0	% terminate the program
