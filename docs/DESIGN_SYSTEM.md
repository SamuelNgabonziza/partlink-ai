# PartLink AI typography

Nunito is the application typeface. The root layout uses `next/font/local` to serve one preloaded variable WOFF2 from the same origin. The English interface uses the official Latin distribution. The system stack covers loading failures and characters outside that font file’s coverage.

| Weight | Use |
|---|---|
| 400 | Body text and entered values |
| 500 | Captions, descriptions and secondary information |
| 600 | Labels, navigation and actions |
| 700 | Section headings, totals and key information |
| 800 | Page headings and hero titles |

Native controls and code-style identifiers inherit the application typeface. Keep tabular figure styling where alignment helps readers compare prices. The exported logo artwork and the synthetic image used as OCR test input retain their original lettering.

The vendored font is the [official Google Fonts Nunito distribution](https://fonts.google.com/specimen/Nunito). Its [SIL Open Font License](../src/app/fonts/OFL-Nunito.txt) ships with the source. The site serves the font without a browser request to Google Fonts.
