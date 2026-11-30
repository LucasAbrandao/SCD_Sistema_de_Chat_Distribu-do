"""Gera o relatório PDF e os diagramas vetoriais usados no README e no relatório.

Dependências: reportlab e pypdf. Execução a partir de qualquer diretório.
Não executa comandos Git, testes da aplicação ou operações de infraestrutura.
"""
from pathlib import Path
import re
import os
from html import escape
from reportlab.pdfgen import canvas
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY
from reportlab.lib import colors
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.graphics.shapes import Drawing, Rect, String, Line, Polygon
from reportlab.graphics import renderSVG
from pypdf import PdfReader
from diagramas import register_fonts, load_drawio

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent
FONT_DIR = Path(os.environ.get('PDF_FONT_DIR', '/System/Library/Fonts/Supplemental'))
# Em outros sistemas, pode-se apontar FONT_DIR para uma pasta com estes TTFs.
for name, filename in [('TNR','Times New Roman.ttf'), ('TNR-Bold','Times New Roman Bold.ttf'), ('TNR-Italic','Times New Roman Italic.ttf')]:
    path = FONT_DIR / filename
    if not path.exists():
        raise SystemExit(f'Fonte ausente: {path}. Ajuste FONT_DIR para os TTFs Times New Roman.')
    pdfmetrics.registerFont(TTFont(name, str(path)))
pdfmetrics.registerFontFamily('TNR', normal='TNR', bold='TNR-Bold', italic='TNR-Italic', boldItalic='TNR-Bold')
register_fonts(FONT_DIR)
INK = colors.HexColor('#202830')
BLUE = colors.HexColor('#30526c')
PALE = colors.HexColor('#f0f3f5')
CM = 28.3464567
W = 21*CM - 5*CM
styles = {
    'body': ParagraphStyle('body',fontName='TNR',fontSize=12,leading=16,alignment=TA_JUSTIFY,spaceAfter=9),
    'h1': ParagraphStyle('h1',fontName='TNR-Bold',fontSize=15,leading=19,spaceAfter=16),
    'h2': ParagraphStyle('h2',fontName='TNR-Bold',fontSize=12,leading=16,spaceBefore=7,spaceAfter=8),
    'cell': ParagraphStyle('cell',fontName='TNR',fontSize=10.3,leading=13),
    'left': ParagraphStyle('left',fontName='TNR',fontSize=12,leading=16,spaceAfter=9),
    'caption': ParagraphStyle('caption',fontName='TNR',fontSize=10.5,leading=13,alignment=TA_CENTER,spaceAfter=10),
    'bullet': ParagraphStyle('bullet',fontName='TNR',fontSize=12,leading=15.5,leftIndent=12,firstLineIndent=-9,spaceAfter=6),
}

def markup(s):
    s = escape(s)
    s = re.sub(r'\*\*(.*?)\*\*', r'<b>\1</b>', s)
    s = re.sub(r'(https://[^\s<]+)', r'<link href="\1" color="#30526c">\1</link>', s)
    return s

def chart():
    d=Drawing(W,226)
    d.add(Rect(0,0,W,226,fillColor=colors.white,strokeColor=None))
    d.add(String(8,209,'Confirmação das mensagens · p95 (ms)',
                 fontName='Diagram-Bold',fontSize=12,fillColor=BLUE))
    d.add(String(8,187,'CARGA MÍNIMA · mediana de três p95 por configuração',
                 fontName='Diagram-Bold',fontSize=10,fillColor=BLUE))
    d.add(String(8,94,'CARGA INTENSA · p95 de uma execução por configuração',
                 fontName='Diagram-Bold',fontSize=10,fillColor=BLUE))
    # Todos os seis p95 mínimos participam das medianas.
    rows=[('1 réplica',64.46,157,False),
          ('2 réplicas',55.75,126,True),
          ('1 réplica',61.91,64,False),
          ('2 réplicas',53.88,33,True)]
    x,scale=110,3.1
    for label,value,y,dark in rows:
        d.add(String(98,y+3,label,fontName='Diagram',fontSize=10,textAnchor='end'))
        d.add(Rect(x,y,value*scale,13,fillColor=BLUE if dark else colors.HexColor('#a6b4be'),strokeWidth=0))
        d.add(String(x+value*scale+10,y+3,f'{value:.2f}'.replace('.',','),fontName='Diagram-Bold',fontSize=10))
    return d

DIAGRAMS={name:load_drawio(OUT/f'{name}.drawio',W) for name in ['arquitetura','dados','envio','postgres','redis']}
DIAGRAMS['latencias']=chart()
for name,d in DIAGRAMS.items(): renderSVG.drawToFile(d,str(OUT/f'{name}.svg'))

def table(lines):
    rows=[[c.strip() for c in ln.strip().strip('|').split('|')] for ln in lines]
    rows=[r for r in rows if not all(re.fullmatch(r':?-+:?',c) for c in r)]
    n=len(rows[0])
    if rows[0][0]=='Seção': widths=[W*.85,W*.15]
    elif rows[0][0]=='Passo': widths=[W*.10,W*.41,W*.49]
    elif n==2: widths=[W*.32,W*.68]
    elif n==3: widths=[W*.32,W*.34,W*.34]
    elif n==5: widths=[W*.21,W*.12,W*.23,W*.21,W*.23]
    else: widths=[W/n]*n
    cells=[[Paragraph(('<b>'+markup(c)+'</b>') if i==0 else markup(c),styles['cell']) for c in row] for i,row in enumerate(rows)]
    t=Table(cells,colWidths=widths,hAlign='LEFT',repeatRows=1)
    t.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,0),PALE),('VALIGN',(0,0),(-1,-1),'TOP'),('LINEBELOW',(0,0),(-1,0),.7,BLUE),('LINEBELOW',(0,1),(-1,-1),.3,colors.HexColor('#cdd3d8')),('TOPPADDING',(0,0),(-1,-1),6),('BOTTOMPADDING',(0,0),(-1,-1),6),('LEFTPADDING',(0,0),(-1,-1),7),('RIGHTPADDING',(0,0),(-1,-1),7)]))
    return [t,Spacer(1,11)]

def parse(source):
    story=[]; lines=source.splitlines(); i=0
    while i<len(lines):
        line=lines[i].strip()
        if not line: i+=1; continue
        if line=='<!-- pagebreak -->': story.append(PageBreak()); i+=1; continue
        if line.startswith('|'):
            group=[]
            while i<len(lines) and lines[i].strip().startswith('|'): group.append(lines[i]); i+=1
            story.extend(table(group)); continue
        if line.startswith('!['):
            match=re.match(r'!\[(.*?)\]\((.*?)\)',line)
            caption,path=match.groups(); name=Path(path).stem
            story.append(KeepTogether([DIAGRAMS[name],Spacer(1,6),Paragraph(markup(caption),styles['caption'])])); i+=1; continue
        if line.startswith('# '): story.append(Paragraph(markup(line[2:]),styles['h1'])); i+=1;continue
        if line.startswith('## '): story.append(Paragraph(markup(line[3:]),styles['h2']));i+=1;continue
        if line.startswith('- '): story.append(Paragraph('- '+markup(line[2:]),styles['bullet']));i+=1;continue
        group=[line];i+=1
        while i<len(lines) and lines[i].strip() and not lines[i].strip().startswith(('#','|','![','<!--','- ')):
            group.append(lines[i].strip());i+=1
        joined=' '.join(group)
        style='left' if 'https://' in joined else 'body'
        story.append(Paragraph(markup(joined),styles[style]))
    return story

def footer(c,doc):
    c.saveState();c.setFont('TNR',12);c.drawString(3*CM,1.15*CM,str(doc.page));c.restoreState()

def cover(c,doc):
    c.saveState()
    left=3*CM; width=W
    def block(text,y,size=12,leading=17):
        st=ParagraphStyle('cover',fontName='TNR-Bold',fontSize=size,leading=leading,alignment=TA_CENTER)
        p=Paragraph(text,st); _,h=p.wrap(width,200);p.drawOn(c,left,y-h)
    block('CENTRO FEDERAL DE EDUCAÇÃO TECNOLÓGICA DE MINAS GERAIS<br/>DEPARTAMENTO DE COMPUTAÇÃO<br/>CURSO DE ENGENHARIA DE COMPUTAÇÃO',755)
    block('Pedro Augusto de Portilho Ronzani<br/>Lucas Andrade Brandão',585)
    block('Sistema de Chat Distribuído',481,16,21)
    block('Arquitetura, implementação e avaliação experimental',450,12,17)
    st=ParagraphStyle('note',fontName='TNR',fontSize=12,leading=16,alignment=TA_JUSTIFY)
    p=Paragraph('Relatório técnico apresentado à disciplina de Sistemas Distribuídos do CEFET-MG, como parte do Trabalho Final.<br/><br/>Professora: Michelle Hanne.',st)
    _,h=p.wrap(width*.54,200);p.drawOn(c,left+width*.46,355-h)
    block('BELO HORIZONTE<br/>2026',85)
    c.restoreState()

def build(source,target):
    text=source.read_text()
    text=text.split('<!-- pagebreak -->',1)[1]
    story=parse(text)
    story=[Spacer(1,1),PageBreak()]+story
    doc=SimpleDocTemplate(str(target),pagesize=(21*CM,29.7*CM),rightMargin=2*CM,leftMargin=3*CM,topMargin=3*CM,bottomMargin=2*CM,title='Sistema de Chat Distribuído - Relatório',author='Pedro Augusto de Portilho Ronzani; Lucas Andrade Brandão',pageCompression=1)
    doc.build(story,onFirstPage=cover,onLaterPages=footer)
    pages=len(PdfReader(str(target)).pages)
    print(f'{target.relative_to(ROOT)}: {pages} páginas')
    if pages!=10: raise SystemExit(f'Relatório deveria ter 10 páginas; obtidas {pages}. Revisar paginação.')

def export_previews():
    """Exporta a arquitetura, os diagramas didáticos e o gráfico em PNG; requer Poppler."""
    import subprocess
    from tempfile import TemporaryDirectory
    from reportlab.graphics import renderPDF
    with TemporaryDirectory(prefix='scd-diagramas-') as temporary:
        for name in ['arquitetura', 'postgres', 'redis', 'latencias']:
            source = Path(temporary) / f'{name}.pdf'
            renderPDF.drawToFile(DIAGRAMS[name], str(source))
            subprocess.run(['pdftoppm', '-singlefile', '-scale-to', '1600', '-png',
                            str(source), str(OUT/name)], check=True)

if __name__=='__main__':
    import sys
    if '--png' in sys.argv:
        export_previews()
    build(ROOT/'docs/relatorio/relatorio.md',ROOT/'docs/relatorio/relatorio.pdf')
