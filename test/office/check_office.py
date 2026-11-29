"""Opens generated Office files with independent parsers and prints what they contain as JSON."""
import json
import sys
import warnings
import zipfile
import xml.etree.ElementTree as ET

import docx
import openpyxl

result = {}
for path in sys.argv[1:]:
    info = {}
    with zipfile.ZipFile(path) as archive:
        info['badCrc'] = archive.testzip()
        info['parts'] = sorted(archive.namelist())
        bad = []
        for name in archive.namelist():
            if name.endswith('.xml') or name.endswith('.rels'):
                try:
                    ET.fromstring(archive.read(name))
                except ET.ParseError as error:
                    bad.append(f'{name}: {error}')
        info['badXml'] = bad
        if path.endswith('.docx'):
            document = archive.read('word/document.xml').decode('utf-8')
            info['documentXml'] = document
            rels = archive.read('word/_rels/document.xml.rels').decode('utf-8')
            info['embedsResolve'] = all(f'Id="{rid}"' in rels for rid in __import__('re').findall(r'r:embed="([^"]+)"', document))
            info['headers'] = {name: archive.read(name).decode('utf-8') for name in archive.namelist() if name.startswith('word/header')}
    if path.endswith('.docx'):
        opened = docx.Document(path)
        info['paragraphs'] = [paragraph.text for paragraph in opened.paragraphs]
        info['tables'] = [[[cell.text for cell in row.cells] for row in table.rows] for table in opened.tables]
        info['images'] = len(opened.inline_shapes)
    else:
        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter('always')
            book = openpyxl.load_workbook(path)
        info['warnings'] = ' | '.join(str(item.message) for item in caught)
        info['sheets'] = {sheet.title: [[cell.value for cell in row] for row in sheet.iter_rows()] for sheet in book.worksheets}
        info['types'] = {sheet.title: [[cell.data_type for cell in row] for row in sheet.iter_rows()] for sheet in book.worksheets}
    result[path] = info
print(json.dumps(result))
