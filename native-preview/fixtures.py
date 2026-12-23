from docx import Document
from pptx import Presentation
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from sys import argv
root = Path(argv[1])
doc=Document()
doc.add_heading('FolioTrace 现场测试',level=1)
doc.add_paragraph('Office 文件只读预览 / 12.34')
doc.save(root/'中文 测试.docx')
deck=Presentation()
page=deck.slides.add_slide(deck.slide_layouts[0])
page.shapes.title.text='FolioTrace 研究过程'
page.placeholders[1].text='Office 插件本地实测'
deck.save(root/'中文 测试.pptx')
rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
sr='http://schemas.openxmlformats.org/spreadsheetml/2006/main'
r='http://schemas.openxmlformats.org/package/2006/relationships'
with ZipFile(root/'中文 测试.xlsx','w',ZIP_DEFLATED) as z:
    z.writestr('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>')
    z.writestr('_rels/.rels',f'<Relationships xmlns="{r}"><Relationship Id="rId1" Type="{rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>')
    z.writestr('xl/workbook.xml',f'<workbook xmlns="{sr}" xmlns:r="{rel}"><sheets><sheet name="工况" sheetId="1" r:id="rId1"/></sheets></workbook>')
    z.writestr('xl/_rels/workbook.xml.rels',f'<Relationships xmlns="{r}"><Relationship Id="rId1" Type="{rel}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>')
    z.writestr('xl/worksheets/sheet1.xml',f'<worksheet xmlns="{sr}"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>转角</t></is></c><c r="B1"><v>12.34</v></c></row></sheetData></worksheet>')
