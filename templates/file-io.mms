% Template: File I/O — write a file with Fopen/Fwrite/Fclose
% file-io.mms: every file TRAP takes $255 = address of an argument
% block of OCTAs; the file handle is the Z field of the TRAP.
%   Fopen:  (name, mode)     Fwrite/Fread: (buffer, size)
% All return a negative value in $255 on failure.
%
% Expected output (and a file "mmix-out.txt" containing the text):
%   Wrote: Written by MMIX.

Fh	IS	3	% handles 0..2 are StdIn/StdOut/StdErr
Len	IS	17	% length of Text without the NUL

	LOC	Data_Segment
	GREG	@
Name	BYTE	"mmix-out.txt",0
Text	BYTE	"Written by MMIX.",#a,0
Prefix	BYTE	"Wrote: ",0
Fail	BYTE	"I/O error",#a,0
	LOC	(@+7)&-8
WArgs	OCTA	Name,BinaryWrite	% Fopen(name, mode) for writing
WBuf	OCTA	Text,Len	% Fwrite(buffer, size)
RArgs	OCTA	Name,TextRead	% Fopen(name, mode) for reading
RBuf	OCTA	Buffer,80	% Fgets(buffer, size)
Buffer	LOC	@+80

	LOC	#100
Main	LDA	$255,WArgs
	TRAP	0,Fopen,Fh	% open mmix-out.txt for writing
	BN	$255,Error
	LDA	$255,WBuf
	TRAP	0,Fwrite,Fh	% write Len bytes
	BN	$255,Error
	TRAP	0,Fclose,Fh	% flush and close
% Read the file back to show that it worked.
	LDA	$255,RArgs
	TRAP	0,Fopen,Fh	% reopen the same handle for reading
	BN	$255,Error
	LDA	$255,RBuf
	TRAP	0,Fgets,Fh	% read the first line
	BN	$255,Error
	TRAP	0,Fclose,Fh
	LDA	$255,Prefix
	TRAP	0,Fputs,StdOut
	LDA	$255,Buffer
	TRAP	0,Fputs,StdOut
	TRAP	0,Halt,0
Error	LDA	$255,Fail
	TRAP	0,Fputs,StdErr
	TRAP	0,Halt,0
