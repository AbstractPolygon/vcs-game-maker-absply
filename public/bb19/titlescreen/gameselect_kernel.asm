; The game select minikernel - "GAME" and the game number, drawn by the 48x1 core
;
; Adapted from the Titlescreen Kernel 1.8's titlescreen/asm/gameselect_kernel.asm. Changes from the
; original (see public/bb19/includes/UPSTREAM_CHANGES.md):
; - the number of rows is gameselect_rows (5 for the kernel's font, 8 for a Score tab font), set by the
;   generated driver before this file (generators/bbasic/titlescreen.js); a digit is 5 or 8 bytes;
; - the number is title_gamenumber (a variable of the game, "Set game number to" and the other Game select
;   blocks), not a byte of the image file;
; - a number under 10 is drawn as one digit, in the tens' place, with the blank picture after it (the
;   original showed a leading zero);
; - the playfield is cleared and the line color set as the 48x1 copies do (48x1_1_kernel.asm), so
;   what a graphic above left in PF1/PF2 is not drawn beside the number.
; The pictures (bmp_gameselect_CHAR0 to CHAR3, the label and a blank) and the digits (font_gameselect_img)
; are generated with the card's data, each table in one page.

draw_gameselect_display
	lda #0
	sta GRP0
	sta GRP1
	sta PF1
	sta PF2

	ldy #(gameselect_rows-1)
	sty aux2

	lda titlescreencolor
	sta aux4
	sta COLUPF

	lda bmp_gameselect_color
	sta COLUP0
	sta COLUP1

	;change the game number to a BCD number in temp4
	lda title_gamenumber
	sta temp3
	lda #0
	sta temp4
	ldx #8
	clc
	sed
gameselect_tobcd
	asl temp3
	lda temp4
	adc temp4
	sta temp4
	dex
	bne gameselect_tobcd
	cld

	;the ones digit, then the tens digit (as the original, the digits are worked out first: on the standard kernel scorepointers+6 to +11
	;are temp1 to temp6, and temp3 and temp4 are scorepointers+8 and +9)
	lda temp4
	and #$0f
 if gameselect_rows = 8
	asl
	asl
	asl
 else
	sta temp3
	asl
	asl
	clc
	adc temp3 ; *5
 endif
	clc
	adc #<(font_gameselect_img)
	sta scorepointers+10

	;none: the ones digit in its place and the blank picture after it
	lda temp4
	and #$f0
	beq gameselect_onedigit
 if gameselect_rows = 8
	lsr ; *8
 else
	lsr
	lsr
	sta temp3
	lsr
	lsr
	clc
	adc temp3 ; *5
 endif
	clc
	adc #<(font_gameselect_img)
	sta scorepointers+8
	lda #>(font_gameselect_img)
	sta scorepointers+11
	jmp gameselect_label

gameselect_onedigit
	lda scorepointers+10
	sta scorepointers+8
	lda #<(bmp_gameselect_CHAR3)
	sta scorepointers+10
	lda #>(bmp_gameselect_CHAR3)
	sta scorepointers+11

	;the pictures of the label, and the page of the first digit
gameselect_label
	lda #<(bmp_gameselect_CHAR0)
	sta scorepointers+0
	lda #>(bmp_gameselect_CHAR0)
	sta scorepointers+1
	lda #<(bmp_gameselect_CHAR1)
	sta scorepointers+2
	lda #>(bmp_gameselect_CHAR1)
	sta scorepointers+3
	lda #<(bmp_gameselect_CHAR2)
	sta scorepointers+4
	lda #>(bmp_gameselect_CHAR2)
	sta scorepointers+5
	lda #<(bmp_gameselect_CHAR3)
	sta scorepointers+6
	lda #>(bmp_gameselect_CHAR3)
	sta scorepointers+7
	lda #>(font_gameselect_img)
	sta scorepointers+9
	jmp draw_bmp_48x1_X
