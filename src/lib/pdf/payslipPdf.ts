import path, { resolve } from "node:path";
import { title } from "node:process";
import PDFDocument from "pdfkit";

export interface PayslipPdfData{
    companyName: string;
    note: string;
    monthLabel: string;
    periodLabel: string;
    employee: {name: string; title: string; department: string };
    weekdaysInMonth: number;
    unpaidDays: number;
    preJoinDays: number;
    gross: number;
    lopDeduction: number;
    joiningDeduction: number;
    earnedGross: number;
    basic: number;
    providentFund: number;
    professionalTax: number;
    tds: number;
    net: number;
    generatedOn: string;
}


const FONT_DIR = path.join(process.cwd(), "node_modules", "dejavu-fonts-ttf", "ttf" );
const REGULAR = path.join(FONT_DIR, "DejaVuSans.ttf");
const BOLD = path.join(FONT_DIR, "DejaVuSans-Bold.ttf");

const BRAND = "#4F46E5";
const INK =  "#0F1226";
const MUTED = "#6B7090";
const LINE = "#E3E6F2";
const GOOD = "#0A7F5E";
const BAD = "#C42B4A";

export function money(n: number): string {
    return `${n.toLocaleString("en-IN", {minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

}

export function renderPayslipPdf(d: PayslipPdfData, opts: {compress?: boolean } = {} ): Promise<Buffer> {
    const doc = new PDFDocument({
        size: "A4",
        margin: 48,
        compress: opts.compress ?? true,
        info: {Title: `Payslip ${d.monthLabel} - ${d.employee.name}`, Author: d.companyName, Subject: "Payslip" },

    });
    doc.registerFont("Regular", REGULAR);
    doc.registerFont("Bold", BOLD);

    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    const finished = new Promise<Buffer>((resolve, reject) => {
     
        doc.on("end", () => resolve(Buffer.concat(chunks)));
        doc.on("error", reject);
    });

    const left = 48;
    const width = doc.page.width - 96;
    const right = left + width;
  // ---- header band
    doc.rect(0,0, doc.page.width, 110). fill(BRAND);
    doc.fillColor("#FFFFFF").font("Bold").fontSize(20).text(d.companyName, left, 34, {width:width * 0.65 });
    doc.font("Regular").fontSize(10).fillColor("#DAD9FF").text("PAYSLIP", left, 38, {width, align: "right" });
    doc.font("Bold").fontSize(15).fillColor("#FFFFFF").text(d.monthLabel, left, 60, {width, align: "right" });
    doc.font("Regular").fontSize(10).fillColor("#DAD9FF").text(d.periodLabel,left, 82, {width, align: "right"});
   
    let y = 136;
    doc.fillColor(MUTED).font("Regular").fontSize(9).text("EMPLOYEE", left, y);
    doc.fillColor(INK).font("Bold").fontSize(15).text(d.employee.name, left, y+14, {width:width * 0.6});
    doc.fillColor(MUTED).font("Regular").fontSize(10).text(`${d.employee.title} · ${d.employee.department}`, left, y + 36, {width: width * 0.6});


    const factX = left + width * 0.62;
    const fact = (label: string, value: string, fy: number) => {
        doc.fillColor(MUTED).font("Regular").fontSize(9).text(label, factX, fy, {width:width * 0.38 - 0 });
        doc.fillColor(INK).font("Bold").fontSize(10).text(value, factX, fy, {width:width * 0.38, align: "right" });
     };
     fact("Working days in month", String(d.weekdaysInMonth), y);
     fact("Unpaid days", String(d.unpaidDays), y + 18);
     fact("Days before joining", String(d.preJoinDays), y + 36 );


     y += 76;
     doc.moveTo(left, y).lineTo(right, y).lineWidth(1).strokeColor(LINE).stroke();
     y += 16;

     const heading = (text: string) => {
        doc.fillColor(MUTED).font("Bold").fontSize(9).text(text.toUpperCase(), left, y, {width });
        y+=20;
     };

     const row = (label: string, amount: string, o: {bold?: boolean; color?: string; indent?: boolean }= {}) => {
        doc.fillColor(o.bold ? INK : "#3A4060").font(o.bold ? "Bold" : "Regular").fontSize(10.5);
        doc.text(label, left + (o.indent ? 14 : 0), y, {width: width * 0.65 });
        doc.fillColor(o.color ?? INK).font(o.bold ? "Bold" : "Regular").text(amount, left, y, { width, align: "right" });
        y += 24;
        doc.moveTo(left, y - 6). lineTo(right, y-6).lineWidth(0.5).strokeColor(LINE).stroke();
     };

     heading("Earnings");
     row("Gross salary (full month)", money(d.gross), {bold: true });
     if(d.basic > 0) row("of which basic pay (on pay earned)", money(d.basic), {indent: true });

     y += 6;
     heading("Adjustments");
     let adjusted = false;
     if(d.lopDeduction > 0) {
        row(`Unpaid days (${d.unpaidDays })` , `-${money(d.lopDeduction)}`, {color: BAD });
        adjusted = true; 
     }
     if(d.joiningDeduction > 0) {
        row(`Before Joining (${d.preJoinDays} working days)`, `- ${money(d.joiningDeduction)}` , {color: BAD });
        adjusted = true;
     }

     if(!adjusted) row("No unpaid days or other adjustments", money(0), {indent: true }),

     y+= 6;
     heading("Deductions");
     row("Provident fund", `- ${money(d.providentFund)}`, {color: BAD });
     row("Professional tax", `-${money(d.professionalTax)}`, {color: BAD });
     row("Income tax", `- ${money(d.tds)}` , {color: BAD });

     y+= 10;
     doc.roundedRect(left, y, width, 52, 8).fill("#E1F5EE");
     doc.fillColor(GOOD).font("Bold").fontSize(12).text("Net pay (take-home)", left + 18, y+18, {width: width * 0.5 });
     doc.fontSize(18).text(money(d.net), left, y + 15, {width: width - 18, align: "right" });
     y+= 74;

     if(d.note) doc.fillColor(MUTED).font("Regular").fontSize(8.5).text(d.note, left + 18, y+ 18, {width: width * 0.5 });
     doc.fillColor(MUTED).font("Regular").fontSize(8.5).text(`Generated on ${d.generatedOn}`, left, doc.page.height - 70, {width, align: "right" });

     doc.end();
     return finished;

}

