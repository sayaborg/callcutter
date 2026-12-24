The dials' lettering, each cut down to ASCII and ×. All are under the SIL Open Font License 1.1, from the
`@fontsource` packages; the real dials' own lettering is not sold as a font, so these are the nearest found by eye.

| File | Font | Stands for |
| --- | --- | --- |
| dial-narrow | Archivo Narrow 600 | the narrow Helvetica on CBX400F, HAWK II, GS400, VT250F |
| dial-roboto | Roboto Condensed 500 | the narrow figures on BALIUS, RZ250 |
| dial-helvetica | Arimo 700 | the bold Helvetica on KH250, and Honda's "rpm" |
| dial-medium | Arimo 500 | GT380's Helvetica, and the maker's name |
| dial-square | Michroma 400 | the Eurostile and Microgramma on XJR400, JADE, Civic, drawn narrower and bolder |
| dial-tech | Aldrich 400 | ZX-25R's slanted square figures |

To cut one again: `python3 -m fontTools.subset FONT.woff2 --text='…' --layout-features=kern --flavor=woff2 --output-file=dial-NAME.woff2`.
