# ImagesToBook

A browser-based tool for preparing image-heavy book interiors, including coloring books, workbooks, illustrated books and print-ready PDFs.

**Live app:** [imagestobook.pages.dev](https://imagestobook.pages.dev/)

This repository contains the standalone, open-source editor from ImagesToBook v8.1. It is designed to process imported images and PDF pages locally within the browser.

## Features

- Import images and PDF pages, reorder pages, insert blank pages and save editable project files.
- Configure common book trim sizes, custom sizes, print margins and bleed.
- Fit, fill, crop, rotate and adjust individual page images.
- Preview pages and layout guides; configure page numbers.
- Export PDF with configurable image sampling and quality, including lossless PNG.
- Use a panel-based editor with mobile-responsive controls.

## Run locally

No build step or API key is required. Download or clone this repository, then serve its files over HTTP:

```sh
python -m http.server 8000
```

Open http://localhost:8000/ in a modern browser and select Open editor.

For development, use sample files that you own or have permission to use. Confirm trim size, bleed, margins and final print quality in your publishing platform before publication.

## Contributing

Bug reports, reproducible test cases and focused pull requests are welcome. Please describe your browser, the steps to reproduce the problem, and expected versus actual behavior. Do not include private images, book files, credentials or other sensitive data in issues or commits.

For substantial changes, open an issue first to discuss the intended behavior. Keep updates focused and preserve existing document compatibility where possible.

## Scope and licensing

First-party editor source and documentation are licensed under MIT (see [LICENSE](LICENSE)). The bundled Mozilla PDF.js distribution in `pdf-engine.js` is licensed separately under Apache 2.0 (see [LICENSE-PDFJS.txt](LICENSE-PDFJS.txt)); its embedded copyright and license notices are preserved.

The ImagesToBook name and logo identify the original project; this software license does not grant rights to use the project's branding. Production hosting, advertising configuration, private administration and guide-management infrastructure are not included in this repository.

ImagesToBook is an independent project by Anil Kumar (Siyotron) and is not affiliated with Amazon KDP.
