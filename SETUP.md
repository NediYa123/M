# ตั้งค่าแอปเวอร์ชันแชร์ (ผู้สร้างทำครั้งเดียว ~15 นาที)

หลังตั้งค่าเสร็จ ใครก็ใช้ได้ทันที: **เปิดลิงก์ → เข้าสู่ระบบด้วย Google → ใช้งาน**
ข้อมูลของแต่ละคนอยู่ใน Google Drive ของคนนั้นเอง (โฟลเดอร์ "บัญชีรายรับ-รายจ่าย (แอป)")
แอปใช้สิทธิ์ `drive.file` จึงเห็นได้เฉพาะไฟล์ที่แอปสร้างเอง และไม่มีเซิร์ฟเวอร์กลาง ผู้สร้างจึงไม่เห็นข้อมูลของใคร

---

## ขั้นที่ 1 — อัปโหลดขึ้น GitHub Pages
แนะนำให้สร้าง repo ใหม่ เวอร์ชันเดิม (Apps Script) จะได้ยังใช้ต่อได้
1. github.com → **New** → ตั้งชื่อ เช่น `money` → Public → Create
2. คลิก **uploading an existing file** → ลากไฟล์ทั้งหมดในโฟลเดอร์นี้ลงไป (ทั้ง `vendor/` และ `icons/`) → **Commit changes**
3. **Settings → Pages** → Branch `main` / `(root)` → **Save**
4. ลิงก์แอปจะเป็น `https://nediya123.github.io/money/` (ใช้ชื่อ repo ของคุณ)

## ขั้นที่ 2 — สร้าง Google Cloud project (ฟรี)
1. เข้า **https://console.cloud.google.com** ด้วยบัญชี Google ของคุณ
2. แถบบนกด **Select a project → New project** → ตั้งชื่อ `money-app` → **Create** แล้วเลือก project นี้

## ขั้นที่ 3 — เปิด Google Drive API
1. เมนู ☰ → **APIs & Services → Library**
2. ค้นหา **Google Drive API** → กด **Enable**

## ขั้นที่ 4 — ตั้งค่าหน้าขออนุญาต (Google Auth Platform)
เมนู ☰ → **APIs & Services → OAuth consent screen** (หรือ **Google Auth Platform**) → **Get started**
1. **App information**: App name = `บัญชีรายรับ-รายจ่าย`, User support email = อีเมลคุณ
2. **Audience**: เลือก **External**
3. **Contact information**: อีเมลคุณ → ติ๊กยอมรับนโยบาย → **Create**
4. เมนูซ้าย **Branding** (ไม่บังคับ แต่ควรใส่):
   - App home page: `https://nediya123.github.io/money/`
   - Privacy policy: `https://nediya123.github.io/money/privacy.html`
   - Authorized domains: `nediya123.github.io`
   - **อย่าอัปโหลดโลโก้** เพราะการใส่โลโก้ทำให้ต้องรอ Google ตรวจแอป
5. เมนูซ้าย **Data Access → Add or remove scopes** → ติ๊ก
   - `.../auth/drive.file` (ค้นด้วยคำว่า drive.file)
   - `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`
   → **Update → Save**
6. เมนูซ้าย **Audience** → กด **Publish app** → Confirm ให้สถานะเป็น **In production**
   - ⚠️ ถ้าค้างอยู่ที่ "Testing" จะใช้ได้แค่อีเมลที่เพิ่มเป็น test user และต้องล็อกอินใหม่ทุก 7 วัน

## ขั้นที่ 5 — สร้าง Client ID
1. เมนูซ้าย **Clients → Create client**
2. Application type = **Web application**, Name = `money-web`
3. **Authorized JavaScript origins** → Add URI: `https://nediya123.github.io`
4. **Authorized redirect URIs** → Add URI: `https://nediya123.github.io/money/`
   (ต้องตรงทุกตัวอักษร รวมถึง `/` ตัวท้าย)
5. กด **Create** → คัดลอก **Client ID** (ลงท้าย `.apps.googleusercontent.com`)

## ขั้นที่ 6 — ใส่ Client ID ในแอป
1. ใน GitHub repo เปิดไฟล์ `config.js` → กดไอคอนดินสอ ✏️
2. แก้บรรทัด `CLIENT_ID: '...'` เป็น Client ID ที่คัดลอกมา → **Commit changes**
3. รอ 1–2 นาที แล้วเปิดลิงก์แอปเพื่อทดสอบ

---

## แชร์ให้คนอื่น
ส่งลิงก์ `https://nediya123.github.io/money/` ไปได้เลย
- iPhone: เปิดใน **Safari** → ปุ่มแชร์ → **เพิ่มไปยังหน้าจอโฮม**
- Android: เปิดใน **Chrome** → ⋮ → **ติดตั้งแอป**
- กด **เข้าสู่ระบบด้วย Google** → อนุญาต → ใช้งานได้ทันที

## สิ่งที่ผู้ใช้จะเห็นตอนล็อกอิน
Google จะแสดงชื่อแอปและขออนุญาต "ดู แก้ไข สร้าง และลบเฉพาะไฟล์ Google Drive ที่คุณใช้กับแอปนี้"
แอปใช้สิทธิ์ระดับ non-sensitive จึงไม่มีหน้า "Google hasn't verified this app" ถ้าเคยเห็นหน้านี้ แปลว่าเลือก scope เกินที่บอกไว้ในขั้นที่ 4

## การทำงานของแอป
- บันทึกลงเครื่องก่อน ใช้ได้แม้ไม่มีเน็ต แล้วส่งไป Drive อัตโนมัติเมื่อออนไลน์ (มุมขวาบนแสดงสถานะ ☁️/⏳)
- ใบสำคัญจ่าย PDF สร้างในเครื่อง หน้าแรกเป็นใบสำคัญจ่าย หน้าถัดไปเป็นรูปใบเสร็จและสลิป
- ใน Drive จะเก็บเป็น `บัญชีรายรับ-รายจ่าย (แอป)/2569/11-พฤศจิกายน/...` ข้อมูลตารางอยู่ในไฟล์ `app-data.json`
- เปิดแอปในเครื่องใหม่แล้วล็อกอินบัญชีเดียวกัน ข้อมูลจะดึงจาก Drive มาให้อัตโนมัติ
- การเข้าสู่ระบบหมดอายุทุก 1 ชั่วโมง (ข้อกำหนดของ Google) แอปจะต่ออายุให้เองตอนเปิดแอป โดยหน้าจอจะกระพริบไปหน้า Google แป๊บหนึ่ง
- หน้า "ตั้งค่า" มีปุ่มส่งออก CSV และปุ่มสร้างเป็น Google Sheet

## อัปเดตแอปในอนาคต
อัปโหลดไฟล์ใหม่ทับใน GitHub ผู้ใช้ทุกคนจะได้เวอร์ชันใหม่เองเมื่อเปิดแอป และข้อมูลของทุกคนไม่หาย เพราะอยู่ใน Drive ของแต่ละคน

---

## อัปเดต: ส่วน "ลงทุน" + ล็อก PIN (ธ.ค. 2569)
ไฟล์ใหม่: `invcalc.js`, `invest.js`, `pin.js` · ไฟล์ที่แก้: `index.html`, `app.js`, `sw.js`
อัปโหลดทับใน repo เดิมทั้งหมด ไม่ต้องตั้งค่า Google Cloud ใหม่ (Client ID เดิมใช้ต่อได้)

- **ลงทุน** (เมนูล่างขวา): บันทึกฝาก/ถอน/โอนเงินเข้าพอร์ต ซื้อขายหุ้น ซื้อขายกองทุน (หน่วย + NAV) ปันผล ดูมูลค่ารวม เงินสดคงเหลือ และกำไรขาดทุน
- ซื้อกองทุน **RMF / ThaiESG / ThaiESGX** แล้วยอดจะไปอยู่ในหน้าภาษีช่อง "จากแอป" อัตโนมัติ (ไม่ต้องบันทึกเป็นรายจ่ายซ้ำ)
- **ตั้งค่า** ย้ายไปเป็นปุ่มเฟือง ⚙️ มุมขวาบน
- **PIN**: ตั้งค่า → ล็อกแอปด้วย PIN · ผิด 5 ครั้งต้องรอ · ผิด 10 ครั้งล้างข้อมูลในเครื่อง (ข้อมูลใน Drive ยังอยู่) · ลืม PIN = ล็อกอิน Google ใหม่
