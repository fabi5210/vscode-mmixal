% Hello world in MMIX — prints a string and halts
        LOC     Data_Segment
        GREG    @
Text    BYTE    "Hello, world!",#a,0   % string, newline, NUL
Mask    OCTA    #FF00FF,#ABCDEF     colors? no: hex numbers

        LOC     #100
Main    LDA     $255,Text           $255 ← address of Text
        TRAP    0,Fputs,StdOut      print it
        SET     $1,10
2H      SUB     $1,$1,1             count down
        PBP     $1,2B               loop
        GET     $2,rJ
        FADD    $3,$4,$5; CSZ $6,$7,'a'
        ADD     $256,$1,#1G         invalid register and hex
        FOO     $1,$2               unknown opcode
        TRAP    0,Halt,0
* star comment
