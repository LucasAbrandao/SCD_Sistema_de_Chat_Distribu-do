"""Renderiza o subconjunto draw.io usado nesta entrega como vetores ReportLab.

Os .drawio são a fonte editável. As coordenadas e estilos exportados para os
PDFs/SVGs vêm desses mesmos arquivos: caixas, frames, textos e conectores.
"""
from pathlib import Path
import re
from html import unescape
import xml.etree.ElementTree as ET
from math import atan2, cos, sin
from reportlab.graphics.shapes import Drawing, Rect, String, Line, Polygon, Circle
from reportlab.lib import colors
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont


def register_fonts(directory):
    for name,file in [('Diagram','Arial.ttf'),('Diagram-Bold','Arial Bold.ttf'),('Diagram-Italic','Arial Italic.ttf')]:
        pdfmetrics.registerFont(TTFont(name,str(Path(directory)/file)))


def load_drawio(path,width):
    model=ET.parse(path).find('.//mxGraphModel')
    natural_width=float(model.get('pageWidth'))
    natural_height=float(model.get('pageHeight'))
    d=Drawing(width,natural_height*width/natural_width)
    # Fundo explícito para SVG legível também em previews com tema escuro.
    d.add(Rect(0,0,natural_width,natural_height,fillColor=colors.white,strokeColor=None))
    def style(cell):
        return dict(item.split('=',1) for item in cell.get('style','').split(';') if '=' in item)
    def color(value): return None if value=='none' else colors.HexColor(value)
    def point(p):return float(p.get('x')),natural_height-float(p.get('y'))
    for cell in model.findall('root/mxCell'):
        geo=cell.find('mxGeometry')
        if geo is None:continue
        s=style(cell)
        if cell.get('vertex')=='1':
            x,y,w,h=[float(geo.get(k,'0')) for k in ['x','y','width','height']]
            bottom=natural_height-y-h
            if s.get('dockerIcon') == '1':
                # O mesmo SVG vetorial embutido no draw.io é usado no PDF.
                icon = ET.fromstring(cell.get('iconSvg'))
                sx, sy = w/48, h/32
                for part in icon.iter():
                    tag = part.tag.rsplit('}', 1)[-1]
                    fill = colors.HexColor(part.get('fill', '#2496ED'))
                    if tag == 'rect':
                        ix, iy, iw, ih = [float(part.get(k)) for k in ['x','y','width','height']]
                        d.add(Rect(x+ix*sx,bottom+(32-iy-ih)*sy,iw*sx,ih*sy,fillColor=fill,strokeColor=None))
                    elif tag == 'polygon':
                        points=[]
                        for pair in part.get('points').split():
                            px,py=map(float,pair.split(','));points.extend([x+px*sx,bottom+(32-py)*sy])
                        d.add(Polygon(points,fillColor=fill,strokeColor=None))
                    elif tag == 'circle':
                        d.add(Circle(x+float(part.get('cx'))*sx,bottom+(32-float(part.get('cy')))*sy,float(part.get('r'))*sx,fillColor=fill,strokeColor=None))
                continue
            if s.get('strokeColor')!='none' or s.get('fillColor')!='none':
                d.add(Rect(x,bottom,w,h,rx=8,ry=8,fillColor=color(s.get('fillColor','#FFFFFF')),strokeColor=color(s.get('strokeColor','#333333')),strokeWidth=float(s.get('strokeWidth','1.4')),strokeDashArray=[9,7] if s.get('dashed')=='1' else None))
            value=cell.get('value','')
            if value:
                lines=[unescape(re.sub('<[^>]+>','',line)) for line in re.split(r'<br\s*/?>',value)]
                size=float(s.get('fontSize','21'))
                font={'1':'Diagram-Bold','2':'Diagram-Italic'}.get(s.get('fontStyle'),'Diagram')
                for line in lines:
                    if pdfmetrics.stringWidth(line,font,size)>w-12:
                        raise ValueError(f'Texto maior que caixa em {path.name}/{cell.get("id")}: {line}')
                lead=size*1.22
                baseline=bottom+h/2+(len(lines)-1)*lead/2-size*.34
                left = s.get('align') == 'left'
                tx = x + float(s.get('spacingLeft', '8')) if left else x+w/2
                for i,line in enumerate(lines):
                    d.add(String(tx,baseline-i*lead,line,fontName=font,fontSize=size,textAnchor='start' if left else 'middle',fillColor=colors.HexColor('#111111')))
        elif cell.get('edge')=='1':
            pts=[point(geo.find("mxPoint[@as='sourcePoint']"))]
            pts += [point(p) for p in geo.findall('Array/mxPoint')]
            pts += [point(geo.find("mxPoint[@as='targetPoint']"))]
            for a,b in zip(pts,pts[1:]):
                d.add(Line(*a,*b,strokeColor=colors.black,strokeWidth=float(s.get('strokeWidth','1.3')),strokeDashArray=[7,5] if s.get('dashed')=='1' else None))
            (x1,y1),(x2,y2)=pts[-2:];a=atan2(y2-y1,x2-x1);length=11
            d.add(Polygon([x2,y2,x2-length*cos(a-.44),y2-length*sin(a-.44),x2-length*cos(a+.44),y2-length*sin(a+.44)],fillColor=colors.black,strokeColor=colors.black,strokeWidth=.5))
    d.scale(width/natural_width,width/natural_width)
    return d
