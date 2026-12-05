"""Gera assets/docs/guia-hardware-bios.pdf a partir de assets/js/hwguide.js.

Uso (na raiz do projeto):  python3 tools/gerar_guia_pdf.py
Requer: node e reportlab (pip install reportlab).
"""
import json
import os
import subprocess

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import Image, ListFlowable, ListItem, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from xml.sax.saxutils import escape

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, 'app', 'src', 'main', 'assets')
GUIDE_JS = os.path.join(ASSETS, 'js', 'hwguide.js')
OUT = os.path.join(ASSETS, 'docs', 'guia-hardware-bios.pdf')

guide = json.loads(subprocess.check_output(['node', '-e', 'process.stdout.write(JSON.stringify(require(process.argv[1])))', GUIDE_JS]))

GREEN = colors.HexColor('#22c553')
DARK = colors.HexColor('#0a0f0b')
MUTED = colors.HexColor('#5b6a60')
title = ParagraphStyle('t', fontName='Helvetica-Bold', fontSize=22, leading=26, textColor=DARK)
sub = ParagraphStyle('s', fontName='Helvetica', fontSize=10, leading=14, textColor=MUTED)
h = ParagraphStyle('h', fontName='Helvetica-Bold', fontSize=13, leading=17, textColor=DARK, spaceBefore=10, spaceAfter=4)
body = ParagraphStyle('b', fontName='Helvetica', fontSize=10, leading=14.5, textColor=colors.HexColor('#1d2620'))

story = [
    Table([[Image(os.path.join(ASSETS, 'img', 'logo-orb.png'), 16 * mm, 16 * mm),
            [Paragraph('Orbit Optimizer', sub), Paragraph('Passo a passo de Hardware e BIOS', title)]]],
          colWidths=[20 * mm, None], style=TableStyle([('VALIGN', (0, 0), (-1, -1), 'MIDDLE'), ('LEFTPADDING', (0, 0), (-1, -1), 0)])),
    Spacer(1, 4),
    Paragraph('Guia para deixar o PC pronto para jogar. Mude uma opção por vez e teste antes da próxima.', sub),
    Spacer(1, 8),
]
for i, sec in enumerate(guide, 1):
    story.append(Paragraph('<font color="#22c553">%d.</font> %s' % (i, escape(sec['t'])), h))
    story.append(ListFlowable([ListItem(Paragraph(escape(x), body), leftIndent=12) for x in sec['list']],
                              bulletType='bullet', start='•', leftIndent=12, bulletFontSize=9))
    if sec.get('table'):
        t = Table([[Paragraph(escape(a), body), Paragraph('<b>%s</b>' % escape(b), body)] for a, b in sec['table']],
                  colWidths=[70 * mm, 60 * mm], hAlign='LEFT')
        t.setStyle(TableStyle([('LINEBELOW', (0, 0), (-1, -1), 0.4, colors.HexColor('#d9e2dc')),
                               ('TOPPADDING', (0, 0), (-1, -1), 3), ('BOTTOMPADDING', (0, 0), (-1, -1), 3)]))
        story += [Spacer(1, 4), t]


def footer(c, doc):
    c.saveState()
    c.setFont('Helvetica', 8)
    c.setFillColor(MUTED)
    c.drawString(18 * mm, 10 * mm, 'Orbit Optimizer · guia de Hardware e BIOS')
    c.drawRightString(A4[0] - 18 * mm, 10 * mm, 'página %d' % doc.page)
    c.setStrokeColor(GREEN)
    c.setLineWidth(2)
    c.line(18 * mm, A4[1] - 10 * mm, A4[0] - 18 * mm, A4[1] - 10 * mm)
    c.restoreState()


os.makedirs(os.path.dirname(OUT), exist_ok=True)
SimpleDocTemplate(OUT, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=18 * mm, bottomMargin=18 * mm,
                  title='Orbit Optimizer - Hardware e BIOS', author='Orbit Optimizer').build(story, onFirstPage=footer, onLaterPages=footer)
print('PDF gerado:', OUT)
