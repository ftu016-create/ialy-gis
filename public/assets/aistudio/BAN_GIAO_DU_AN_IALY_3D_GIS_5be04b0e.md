# BÀN GIAO DỰ ÁN – IALY 3D GIS
**Hệ thống quản lý công trình và đường dây 500 kV (Công ty Thủy điện Ialy)**
Ngày lập: 20/12/2026 · Nguồn: toàn bộ cuộc trò chuyện từ yêu cầu ban đầu đến hiện tại.

> Quy ước: **[ĐÃ XONG]** đã làm và đã kiểm tra bằng trình duyệt thử · **[CHƯA KIỂM THỬ THẬT]** đã viết nhưng chưa chạy trong điều kiện thật · **[ĐỀ XUẤT]** mới bàn, chưa làm · **Chưa xác định** = chưa có thông tin.
> Cách xưng hô: người dùng tự xưng **"anh"**, gọi Claude là **"em"**. Trả lời bằng **tiếng Việt**.

---

## 0. TÀI LIỆU / FILE ĐI KÈM (người dùng cần đính kèm khi sang chat mới)
| File | Vai trò |
|---|---|
| `BAN_GIAO_DU_AN_IALY_3D_GIS.md` | Tài liệu này |
| `ialy-3d-gis-artifact-source.html` | Mã nguồn đầy đủ MỚI NHẤT của ứng dụng chạy trên Claude Artifact (1 file, ~62 KB) |
| `ialy-3d-gis-vite.zip` | Dự án React + TypeScript + Vite dựng lại từ bản Artifact mới nhất (ngày 20/12/2026) |
| `ialy-3d-gis.html` | **BẢN CŨ (18/12), KHÔNG DÙNG** – chỉ còn là tàn dư |
| `thông_số_đường_dây_500kv.md` (người dùng đã tải lên) | Tài liệu thông số kỹ thuật các ĐDK, đã nhập vào ứng dụng |

Nguồn sự thật của ứng dụng đang chạy: **Artifact** `https://claude.ai/artifact/N8K2j73GNv64BwmwAuXptL`. Claude mới nên đọc mã bằng công cụ Artifact (action `read`) nếu có; nếu không, nhờ người dùng tải lên file `.html` hoặc `.zip` ở trên. Thư mục trong container có thể bị đặt lại giữa các phiên, đừng giả định file còn tồn tại.

---

## 1. TỔNG QUAN DỰ ÁN
- **Tên:** IALY 3D GIS – QUẢN LÝ CÔNG TRÌNH VÀ ĐƯỜNG DÂY 500 kV.
- **Mục tiêu:** ứng dụng web GIS quản lý vị trí công trình, trụ (cột) điện, tuyến đường dây và hồ sơ thiết bị tại khu vực Nhà máy Thủy điện Ialy, Nhà máy Thủy điện Ialy mở rộng (IMR) và Trạm biến áp 500 kV.
- **Vấn đề giải quyết:** thay hồ sơ phân tán bằng hồ sơ điện tử gắn với bản đồ: tra cứu trụ, thông số, ảnh hiện trường, lịch sử kiểm tra, khiếm khuyết, công việc sửa chữa.
- **Phạm vi hiện tại:** 3 công trình, 3 tuyến (ĐDK 1L, ĐDK 2L, ĐDK 575), 21 hồ sơ trụ. **Chưa** làm: mô hình 3D trạm (người dùng hoãn: "làm sau"), quản lý chi tiết thiết bị trong trạm.
- **Đối tượng sử dụng:** người quản lý/vận hành đường dây (người dùng là chuyên viên quản lý; chi tiết vai trò, số người dùng: **Chưa xác định**). Em đã hỏi "dùng ở văn phòng hay hiện trường, có nhiều người nhập liệu không?" – **chưa được trả lời**.
- **Môi trường triển khai hiện tại:** trang Claude Artifact (có cơ sở dữ liệu dùng chung của nền tảng). **Dự định:** GitHub + Vercel (chưa thực hiện).
- **Kết quả cuối mong muốn:** ứng dụng quản lý giám sát đường dây "chuyên nghiệp, hiệu quả, thiết thực, giao diện dễ dùng", dữ liệu xem được từ mọi máy, mọi lúc.

---

## 2. YÊU CẦU CHỨC NĂNG

### 2.1 Yêu cầu gốc (prompt đầu tiên của người dùng) – các điểm bắt buộc
- Bản đồ là trung tâm (85–90% diện tích), thanh trên cùng, thanh bên trái, bảng thông tin bên phải; bảng thu gọn/mở rộng; toàn bộ tiếng Việt; hiển thị tốt 1920×1080.
- Không dùng Google Maps API key; không yêu cầu dịch vụ trả phí; nền ArcGIS World Imagery (`https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer`) có thể dùng; phải có nền dự phòng, **không được để bản đồ trắng**; **không tuyên bố có địa hình 3D thực** khi chưa có dữ liệu độ cao.
- Không tự thêm cột, không làm tròn/điều chỉnh tọa độ gốc, **không nội suy tọa độ**; nhập theo thứ tự (vĩ độ, kinh độ); đường dây nối đúng thứ tự cột.
- Không tự điền thông số kỹ thuật/vận hành khi chưa có dữ liệu (để trống cho người quản lý nhập).
- Không có nút chỉ để trang trí; dữ liệu phải lưu bền vững; thiếu cấu hình Firebase không được làm trắng màn hình.
- Ưu tiên (ban đầu): React, TypeScript, CesiumJS, Firebase/Firestore – **không thực hiện đúng như vậy** (xem mục 6).
- Thứ tự ưu tiên bước làm: (1) bản đồ + công trình → (2) cột + tuyến → (3) giao diện + quản lý hồ sơ → (4) lưu trữ, sao lưu, xuất dữ liệu.

### 2.2 Chức năng đã có [ĐÃ XONG – kiểm tra bằng trình duyệt thử, chưa trên nhiều máy thật]

**Bản đồ**
- Bản đồ 2D tự vẽ bằng SVG (chiếu Web Mercator), kéo/cuộn chuột phóng to-thu nhỏ, nút ＋ － ◎ (định vị lại toàn bộ), thước tỷ lệ, hiển thị vĩ độ/kinh độ con trỏ, tự căn khung khi mở.
- Lớp: Công trình, Cột điện, Tuyến đường dây, Nhãn tên cột, **Tô màu theo tình trạng** (mặc định tắt). Bảng lớp ở góc trái bản đồ.
- Marker trụ hình thoi theo màu tuyến; vòng đỏ nét đứt khi trụ có khiếm khuyết chưa xử lý; marker công trình hình tròn có nhãn tên ngắn.
- Đường dây: 1 đường mỗi tuyến, nền đen + nét màu; bấm vào đường mở hồ sơ tuyến; chọn tuyến thì làm nổi bật, các tuyến khác mờ đi.
- Nền: **ảnh vệ tinh tĩnh** (căn tọa độ) + ArcGIS trực tuyến thử tải (phủ lên nếu tải được; ô lỗi tự bị xóa); ngoài vùng ảnh là nền lưới tối. Đã **bỏ** banner "Không tải được ảnh vệ tinh…".
- Bản đồ không có 2D/3D, không có địa hình.

**Thanh trên cùng:** logo, tên hệ thống, ô tìm kiếm (mã/tên/tuyến; Enter bay tới kết quả đầu), Toàn màn hình, Danh sách (ẩn/hiện thanh trái), **📊 Tổng quan**, 🗂 Quản lý dữ liệu, 💾 Sao lưu.

**Thanh trái:** nhóm CÔNG TRÌNH (bấm để bay tới, mở popup); nhóm TUYẾN ĐƯỜNG DÂY (hộp bật/tắt từng tuyến, bấm tên để làm nổi bật, nút ⓘ mở hồ sơ tuyến); nhóm DANH SÁCH CỘT (chia theo tuyến, lọc theo tuyến và trạng thái "có/chưa có tọa độ", cột chưa có tọa độ hiện "Chưa cập nhật vị trí").

**Popup & menu**
- Bấm trái trụ: popup (mã, tuyến, tọa độ gốc, trạng thái hồ sơ, nút "Xem hồ sơ chi tiết").
- Bấm phải trụ: menu 10 mục (Thông tin cơ bản, Thông số kỹ thuật, Thông số vận hành, Lịch sử kiểm tra, Khiếm khuyết (tồn tại), Công việc sửa chữa, Vị trí và tọa độ, Chỉnh sửa thông tin, Cập nhật hình ảnh (mục Kiểm tra), Xóa hồ sơ). Bản gốc yêu cầu 11 mục gồm 2 mục ảnh – đã bỏ theo yêu cầu sau của người dùng.
- Bấm công trình: popup có ảnh, mã, tọa độ, mô tả, nút "Hồ sơ công trình".

**Hồ sơ trụ** (bảng bên phải, 7 tab): Cơ bản (tên, đơn vị quản lý, ngày cập nhật, trạng thái hồ sơ, tuyến, **đánh giá tình trạng**: Chưa đánh giá / Tốt / Cần theo dõi / Cần xử lý – do người quản lý chọn, không tự động) · Kỹ thuật (loại cột, chiều cao, vật liệu, loại móng, số mạch, dây dẫn, cách điện, **kiểu tiếp địa, kiểu bu lông neo, chiều dài khoảng cột tới trụ trước (m, theo tài liệu)**, ghi chú) · Vận hành (điện áp, tình trạng vận hành, ngày kiểm tra gần nhất, ghi chú) · **Kiểm tra** (bản ghi mới mỗi lần, không ghi đè: ngày, người, nội dung, tình trạng phát hiện, kiến nghị, **ảnh hiện trường nhiều ảnh**, thêm/xóa ảnh sau) · **Khiếm khuyết** (nhóm: Kết cấu cột, Móng, Tiếp địa, Cách điện, Dây dẫn, Hành lang tuyến, Khác; bộ phận bị ảnh hưởng; mô tả; mức độ Thấp/Trung bình/Cao "theo quy trình đơn vị duyệt"; ngày; biện pháp; đổi trạng thái khắc phục; nút "Tạo việc sửa chữa") · **Công việc** (6 bước: Phát hiện → Đề xuất xử lý → Phê duyệt → Thực hiện → Nghiệm thu → Đã đóng; hạn, người phụ trách, cảnh báo "Quá hạn", nhật ký chuyển bước; khi đóng việc **tự thêm một dòng vào lịch sử kiểm tra**) · Vị trí (vĩ độ, kinh độ, bay tới cột; hiển thị khoảng cách tới cột trước/sau). Có nút Xóa hồ sơ (có hộp xác nhận).

**Hồ sơ đường dây** (bấm đường hoặc nút ⓘ): số cột (có/chưa có tọa độ), chiều dài theo tọa độ (tổng đoạn thẳng, chỉ minh họa), **bảng khoảng cách giữa các cột** (tính từ tọa độ + số "tài liệu"), tên, màu, đơn vị quản lý, điện áp, số mạch, dây dẫn, cách điện, ghi chú; nút Lưu, Bay tới tuyến, Xóa tuyến (chỉ khi tuyến không còn cột); danh sách cột.

**Hồ sơ công trình** (4–5 tab): Cơ bản (mã, tên, tọa độ, **tên ngắn trên bản đồ**, đơn vị quản lý, trạng thái, mô tả) · Kỹ thuật (loại công trình, cấp điện áp, sơ đồ nối điện, số ngăn lộ, số máy biến áp/tổ máy, diện tích, năm vận hành, ghi chú – để trống) · Ảnh (xem lớn, thêm có ngày/chú thích, xóa) · **Thiết bị** (mã, tên, loại [Máy biến áp, Máy cắt, Dao cách ly, Máy biến dòng, Máy biến điện áp, Chống sét, Cột cổng / giá đỡ, Tủ điều khiển - bảo vệ, Khác], ngăn lộ, hãng, model, năm sản xuất, đánh giá tình trạng, **thông số kỹ thuật (nhiều dòng)**, ghi chú; có Sửa/Xóa) · **Kiểm tra** (như trụ, thêm ô "Thiết bị liên quan: Toàn trạm hoặc 1 thiết bị", ảnh hiện trường).

**Tổng quan (dashboard)** – hộp thoại: số cột, có tọa độ, đã kiểm tra (x/21), khiếm khuyết chưa xử lý, mức Cao, việc đang làm, quá hạn; phân bố tình trạng; danh sách "Cần chú ý" (bấm để bay tới và mở tab Khiếm khuyết); nút Xuất báo cáo CSV.

**Quản lý dữ liệu:** thêm cột, thêm tuyến, xuất CSV, Sao lưu/Khôi phục JSON, Đặt lại dữ liệu mẫu (xác nhận). CSV gồm: mã, tên, tuyến, vĩ độ, kinh độ, trạng thái, đơn vị, ngày cập nhật, loại cột, chiều cao, điện áp, tình trạng vận hành, đánh giá tình trạng, số khiếm khuyết chưa xử lý, số việc đang thực hiện, kiểm tra gần nhất, khoảng cách tới cột trước (m).

**Lưu trữ/đồng bộ:** xem mục 4.

### 2.3 Chưa làm / chỉ đề xuất
- **[ĐỀ XUẤT – chưa làm]** Phân cấp tài sản đến từng bộ phận của trụ (hiện chỉ chọn "bộ phận" từ danh mục khi ghi khiếm khuyết); kiểm tra bằng điện thoại + lưu tạm khi mất mạng; so sánh ảnh theo thời gian; lịch kiểm tra tự động/nhắc việc; báo cáo PDF; chấm điểm rủi ro (cần ngưỡng do chuyên gia duyệt – KHÔNG để AI tự quyết định an toàn); UAV/ảnh nhiệt/AI.
- **Chưa làm:** khiếm khuyết và công việc sửa chữa cho **trạm/công trình** (hiện trạm chỉ có Kiểm tra + Thiết bị); vị trí thiết bị trên mặt bằng; lịch sử kiểm tra theo từng thiết bị; nhập danh mục chi tiết phụ kiện chuỗi sứ (hình 1,2,3 trong file .md – chưa nhập); mô hình 3D trạm; Cesium/3D/địa hình; đăng nhập/phân quyền tự xây; phê duyệt công việc theo từng người.
- **Mô hình 3D trạm (người dùng đã hoãn):** cần bản vẽ mặt bằng (DWG/DXF/PDF có tỷ lệ + tọa độ mốc), sơ đồ một sợi + danh sách thiết bị (kích thước/vị trí), mô hình 3D có sẵn nếu có (BIM/Revit/SketchUp/glTF…), ảnh/video thực tế. Cảnh báo: bản vẽ trạm 500 kV nhạy cảm → cần đăng nhập/phân quyền trước khi đưa dữ liệu thật lên hosting công khai.

---

## 3. YÊU CẦU GIAO DIỆN VÀ TRẢI NGHIỆM
- **Phong cách:** nền tối kiểu trung tâm điều hành GIS ngành điện; xanh đen, xanh dương, màu cảnh báo nổi bật.
- **Token màu (CSS):** `--bg:#06101d; --p:#0b1a2f; --p2:#10243f; --b:#1c3a60; --t:#dbe8f7; --m:#7f9bbd; --ac:#2f8cff; --wr:#ff8a1f`. Màu tuyến: T1 đỏ `#ff3b3b`, T2 xanh dương `#2f8cff`, T3 vàng `#ffd21f`. Màu công trình: Ialy `#2f8cff`, IMR `#2ecc71`, Trạm 500 kV `#ff8a1f`. Màu tình trạng: Chưa đánh giá `#8aa0b8`, Tốt `#2ecc71`, Cần theo dõi `#ffd21f`, Cần xử lý `#ff4d4d`.
- **Bố cục:** thanh trên + thanh trái (290 px, ẩn được) + bản đồ chiếm phần còn lại + bảng hồ sơ nổi bên phải (≤400 px); bảng lớp dữ liệu ở góc **trái** bản đồ (đã chuyển khỏi góc phải vì bị bảng hồ sơ che).
- **Nguyên tắc người dùng nhấn mạnh:** bản đồ là trung tâm; không dùng giao diện bảng quản trị truyền thống làm màn hình chính; mọi nút phải có chức năng thật; tiếng Việt; đơn giản, dễ dùng; "chuyên nghiệp, hiệu quả, thiết thực"; bảng thu gọn được; nhãn bản đồ ngắn gọn.
- **Nhãn công trình trên bản đồ (do người dùng quy định):** `NMTĐ IALY`, `NMTĐ IALY MR`, `TRẠM 500KV TĐ IALY`.
- **Yêu cầu bỏ/loại:** bỏ banner "Không tải được ảnh vệ tinh…"; bỏ chữ "Đã xem gần đây" và **mọi biểu tượng, chữ của Google** trên ảnh nền; bỏ tab "Ảnh định kỳ" rồi bỏ cả tab "Ảnh thực tế" của trụ (vì đã có ảnh trong mục Kiểm tra).
- **Phương án không phù hợp:** xem mục 6.2 (đặc biệt: nền ArcGIS trực tuyến không tải được trên trang Artifact; hộp thoại `alert/confirm/prompt` và tải file trực tiếp không chạy trên trang Artifact nên đã thay bằng hộp thoại tự làm và ô sao chép).

---

## 4. KIẾN TRÚC VÀ CÔNG NGHỆ

### 4.1 Bản đang chạy – Claude Artifact (nguồn sự thật)
- **Công nghệ:** 1 file HTML + CSS + JavaScript thuần (không React, không thư viện ngoài); bản đồ SVG tự viết; **không dùng CesiumJS** (xem 6.2).
- **Khung chạy:** trang Artifact có chính sách bảo mật nội dung chặn tải ảnh/script từ máy chủ ngoài (chỉ cho vài host script như cdnjs, jsdelivr); API riêng: `claude.use('db')`, `claude.use('assets')`, `claude.use('user')`.
- **Capabilities đã khai báo khi xuất bản:** `{"assets":{"upload":"interact"},"db":{},"user":{}}` (khi sửa bằng action `edit` cấu hình này được giữ nguyên; khi xuất bản lại file bằng `publish` thì cần khai báo lại).
- **Các khối chính trong mã (tên hàm quan trọng):** dữ liệu `RAW`, `seed()`, `seedRaw()`, `docFix()` (đổi tên + thông số), `load()`, `save()`; bản đồ `draw()`, `fit()`, `fly()`, `zoom()`, `buildTiles()`, `BG`/`BGIMG`; thanh trái `side()`; hồ sơ trụ `pn()`, `openP()`, `saveF()`; khiếm khuyết/công việc `addSub()`, `mkWO()`, `advWO()`, `addWO()`, `dash()`; hồ sơ tuyến `openR()`, `saveR()`, `delR()`, `segs()`, `nb()`, `dist()`; hồ sơ công trình `openW()`, `wpn()`, `saveWF()`, `fixW()`, `addEq()`, `editEq()`, `histHTML()`, `addWH()`; ảnh `upImgs()`, `getA()`, `delAsset()`; đồng bộ `initDB()`, `onSnap()`, `applyDB()`, `syncOut()`, `ents()`, `ky()`; quản lý dữ liệu `mgmt()`, `csv()`, `bk()`, `restore()`, `ask()`, `mo()`.
- **Hằng danh mục:** `COND`, `CC`, `CATS`, `PARTS`, `STEPS`, `EQK`, `TABS`, `FD`, `WFD`, `RMAP`, `NEWID`, `SPN`, `TYP`, `RI`, `WIMG`, `WSHORT`.

### 4.2 Cơ sở dữ liệu / lưu trữ
- **Cơ sở dữ liệu dùng chung (của nền tảng Artifact):** 3 collection `works`, `routes`, `poles`; **mỗi thực thể một document**, khóa document = `ky(id)`.
  - Hàm `ky(id)`: giữ nguyên ký tự `[A-Za-z0-9_-]`, ký tự khác thay bằng `~<hex mã ký tự>~` (ví dụ: `CT Trạm 500kv` → `CT~20~Tr~1ea1~m~20~500kv`; `ĐDK 1L` → `~110~DK~20~1L`).
  - Sắp thứ tự bằng trường `ord` (số).
  - Trường dữ liệu:
    - **pole:** `id, name, route, lat, lon, unit, updated, status, cond, tech{type,height,material,foundation,circuits,wire,insul,ground,anchor,span,note}, ops{voltage,state,lastCheck,note}, images[], history[{date,by,content,found,rec,imgs[{url,id}]}], issues[{cat,part,text,level,date,fix,done}], wo[{title,due,by,step,log[{s,d}]}], ord`.
    - **route:** `id, name, color, on, info{unit,voltage,circuits,wire,insul,note}, ord`.
    - **work:** `id, name, lat, lon, color, desc, short, unit, status, tech{kind,volt,scheme,bays,trans,area,since,note}, images[{src,id,cap,date}], eq[{code,name,kind,bay,maker,model,year,state,spec,note}], history[{date,by,eq,content,found,rec,imgs}], ord`.
- **Đồng bộ:** `onSnapshot` 3 collection; lần đầu nếu cơ sở dữ liệu rỗng và người dùng có quyền ghi thì đẩy dữ liệu local/mẫu lên; sau đó nguồn sự thật là DB. Ghi theo từng document (so sánh bản sao `shadow`). Người chỉ có quyền xem: báo "Chỉ xem", thay đổi bị hoàn tác. Chỉ báo ở góc dưới bản đồ: "☁ Đã đồng bộ" / "👁 Chỉ xem" / "⚠ Chỉ lưu trên máy này".
- **Bộ nhớ đệm local:** `localStorage` khóa **`ialy3d_v1`** (toàn bộ dữ liệu JSON); migration khi tải: `T2-8` điền tọa độ nếu trống, `CT-TBA500` → `CT Trạm 500kv`, ảnh `insp` → `real`, `docFix()` đổi mã T1/T2/T3 cũ.
- **Ảnh:** ưu tiên kho ảnh (assets) của tài khoản chủ trang, nén tối đa 1600 px JPEG 0,82; không có quyền kho ảnh thì khi **không có DB** lưu tạm dạng dataURL 900 px trong trình duyệt; khi **có DB mà không có quyền kho ảnh** thì từ chối tải lên (tránh vượt giới hạn 256 KB/document). Xóa ảnh/xóa bản ghi cũng xóa tệp trong kho (trừ khi xóa cả hồ sơ trụ – ảnh trong kho chưa bị xóa theo).
- **Sao lưu/xuất:** tải file trực tiếp không chạy trên trang Artifact → hiện JSON/CSV trong ô văn bản để sao chép; khôi phục bằng dán JSON hoặc chọn file `.json`.

### 4.3 Ảnh nền tĩnh (căn tọa độ) – THÔNG SỐ CẦN BẢO TOÀN
- Ảnh: 930×697 px, ảnh chụp vệ tinh do người dùng cung cấp, đã xóa mọi biểu tượng/chữ Google bằng inpainting (còn vài vệt nhòe ở khu đập IMR, quanh cửa sông Ry Ninh 2 và gần trạm 500 kV).
- Hằng số: `BG = {id:'d4de61af5c83ca79a1bac5ac55c7170e', w:930, h:697, a:3.0726400103905616, x:26823839.392131817, y:15437443.965591937}`.
- Hệ tọa độ "thế giới": điểm ảnh Web Mercator mức zoom 17: `Z = 256·2^17`; `wx(lon)=(lon+180)/360·Z`; `wy(lat)=(1−ln(tan φ+1/cos φ)/π)/2·Z`. `a` = số đơn vị thế giới trên 1 điểm ảnh ≈ 3,557 m/px; `(x,y)` = vị trí góc trên-trái ảnh. Hướng Bắc ở trên.
- Căn bằng **2 điểm:** pixel (226.0, 110.4) ↔ tọa độ trạm Ialy; pixel (605.0, 532.4) ↔ tọa độ Trạm 500 kV. IMR lệch khoảng 80 m so với ghim IMR của Google trong ảnh (tọa độ do người dùng cung cấp giữ nguyên).
- **Cách vẽ (quan trọng):** mỗi `<image>` đặt vị trí/kích thước bằng tọa độ màn hình tính trong `draw()` từ thuộc tính `data-x,data-y,data-w,data-h` (KHÔNG dùng phép biến đổi translate/scale với số khổng lồ – lỗi đã gặp: ảnh biến mất khi phóng to).
- Tệp ảnh trong kho Artifact: nền **`/_blob/d4de61af5c83ca79a1bac5ac55c7170e`**; ảnh công trình: Ialy `5c63fa17bf98772f6d36eb99e539c483`, IMR `950441fd9bca26f755cd1a4a82ffbfea`, Trạm 500 kV `cd7d3e60c48b00582f012960f5eb1c44`. Tệp thừa (không dùng, không có công cụ xóa): `55f7865dd8cc646954bf326f89ccb383`, `1e8af5044885641d08e5f4941818cac8`.
- Ảnh chụp từ nguồn bản đồ trực tuyến của bên thứ ba – **cần kiểm tra điều khoản** nếu công bố rộng rãi.

### 4.4 Bản dự án độc lập React + TypeScript + Vite (`ialy-3d-gis-vite.zip`)
- **Công nghệ:** React 18, TypeScript, Vite 5. `package.json`: `react ^18.3.1`, `react-dom ^18.3.1`, devDependencies `@types/react ^18.3.12`, `@types/react-dom ^18.3.1`, `@vitejs/plugin-react ^4.3.4`, `typescript ^5.6.3`, `vite ^5.4.11`; scripts `dev`, `build` (= `tsc --noEmit && vite build`), `preview`, `typecheck`; `engines.node >=18`. Các số phiên bản chưa được cài thật (môi trường không có mạng).
- **Cấu trúc:**
```
ialy-3d-gis/
  .env.example  .gitignore  README.md  index.html  package.json  tsconfig.json  vercel.json  vite.config.ts
  public/images/  nen-ialy.jpg  cong-trinh-ialy.jpg  cong-trinh-imr.jpg  cong-trinh-tba500.jpg
  src/main.tsx  src/App.tsx  src/styles.css  src/types.ts  src/vite-env.d.ts
  src/components/  Header.tsx  Sidebar.tsx  MapView.tsx  Overlays.tsx
  src/data/seed.ts            (dữ liệu mẫu + docFix; // @ts-nocheck)
  src/engine/app.ts           (toàn bộ logic chuyển từ Artifact; // @ts-nocheck)
  src/services/platform.ts    (platform.use() luôn trả về null → chế độ chỉ lưu cục bộ)
```
- Engine gắn hàm vào `window` (vì HTML sinh động dùng `onclick="..."`); các phép gán biến trong thuộc tính HTML đã đổi thành hàm `setFilt, setRf, setStF, setTab, setWt, fitRoute, runCb, resetSample, setLayer, toggleSide`. Không dùng `React.StrictMode`. Ảnh nền: `/images/nen-ialy.jpg`.
- **Lưu trữ của bản Vite: chỉ `localStorage`** (khóa `ialy3d_v1`) – **không** đồng bộ giữa các máy. Muốn dùng chung cần viết adapter backend trong `src/services/platform.ts` (giao diện `db`: `collection/doc/onSnapshot/set/delete`; `assets`: `upload/delete`; `user`: `can`) hoặc thay bằng backend khác – **chưa làm, chưa thử**.
- Backend, API, dịch vụ bên thứ ba: **chưa có** (ngoài ảnh vệ tinh ArcGIS World Imagery tải trực tuyến, không cần API key). Biến môi trường bắt buộc: **không có**.

---

## 5. HẠ TẦNG VÀ TRIỂN KHAI
- **GitHub:** chưa tạo repository (tên repo, nhánh: **Chưa xác định**). README trong ZIP có lệnh `git init … git push`.
- **Vercel:** chưa triển khai. `vercel.json`: `{"framework":"vite","buildCommand":"npm run build","outputDirectory":"dist"}`. Trên tên miền riêng, ảnh ArcGIS trực tuyến có thể tải được (khác với trang Artifact).
- **Cập nhật bản Artifact:** dùng công cụ Artifact action `edit` (cặp `old_str`/`new_str` sao chép chính xác từ file hiện tại) – hoặc sửa file rồi `publish` kèm `url` (và khai báo lại capabilities). Mỗi lần sửa nên kiểm tra cú pháp (`node --check` trên phần script) và chạy thử bằng Playwright (chặn `https://server.arcgisonline.com/**`; trả file ảnh cho `/_blob/<id>`).
- **Cập nhật bản Vite:** sửa mã → `npm run typecheck` → `npm run build` → đẩy lên GitHub → Vercel tự build. Khi muốn đồng bộ từ bản Artifact: xuất script trích mã (bản mới nhất đã được làm bằng script sinh dự án từ file HTML; script này nằm trong container và có thể mất – nếu cần, tái tạo theo mục 4.4).
- **Bảo mật/xác thực/phân quyền:** không tự xây; dựa vào chia sẻ của Artifact (Người xem chỉ xem; Cộng tác viên trở lên sửa và tải ảnh; chủ trang đầy đủ). Quy tắc ghi DB mặc định của nền tảng (chi tiết: **Chưa xác định**, chưa tự cấu hình). Người chưa đăng nhập không thấy dữ liệu dùng chung. Không có khóa API/mật khẩu nào trong mã.
- **Vấn đề tồn tại:** xem mục 7.2 và 8.

---

## 6. CÁC QUYẾT ĐỊNH ĐÃ THỐNG NHẤT

### 6.1 Quyết định cuối cùng
1. Ứng dụng chạy trước hết như **1 file HTML Artifact** (2D SVG), sau đó chuyển bản Vite để đưa lên GitHub/Vercel theo yêu cầu người dùng.
2. **Dữ liệu dùng chung bằng DB của Artifact** (người dùng yêu cầu "tất cả các máy đều xem được tất cả dữ liệu").
3. **Ảnh lưu vào kho ảnh của tài khoản chủ trang** (người dùng yêu cầu "lưu ở tài khoản anh cung cấp"; em không nhận/không cần mật khẩu).
4. **T2-8 có tọa độ** `14.20908991578518, 107.80789349840369` (người dùng cung cấp sau yêu cầu gốc "chưa có tọa độ"). Khi chuyển Vite người dùng viết "T2-8 vẫn chưa có tọa độ" nhưng em giữ dữ liệu mới nhất và đã báo; người dùng không phản đối.
5. **Đổi mã công trình** `CT-TBA500` → **`CT Trạm 500kv`**.
6. **Tọa độ công trình hiện hành** (do người dùng cung cấp, lấy theo vị trí ảnh trên bản đồ, thay tọa độ gốc): xem mục 10.
7. **Bỏ** tab "Ảnh định kỳ" và "Ảnh thực tế" của trụ; ảnh hiện trường nằm trong mục **Kiểm tra** (trụ và trạm).
8. **Đường dây là đối tượng có hồ sơ riêng**; thêm thuộc tính **khoảng cách giữa các trụ** (tính từ tọa độ + số theo tài liệu).
9. Hướng "quản lý tài sản" chọn mức vừa phải (tổng quan, tình trạng, khiếm khuyết, công việc 6 bước); **không** chấm điểm rủi ro tự động; mức độ khiếm khuyết do người dùng chọn theo quy trình đơn vị; ứng dụng chỉ quản lý hồ sơ/tiến độ, không thay quy trình an toàn – vận hành.
10. Nền bản đồ = **ảnh vệ tinh tĩnh** căn tọa độ + ArcGIS trực tuyến nếu tải được; **không còn banner cảnh báo**; mọi biểu tượng/chữ Google trên ảnh đã xóa.
11. **Tên tuyến/trụ theo file .md:** T1 → `ĐDK 1L`, T2 → `ĐDK 2L`, T3 → `ĐDK 575`; trụ: `Xà Pooc tích CT-1L`, `1L1`…`1L6`, `Xà Pooc tích OPY-1L`; `Xà Pooc tích CT-2L`, `2L1`…`2L6`, `Xà Pooc tích OPY-2L`; `VT1`…`VT5`. Tên hiển thị (trường `name`): "Trụ 1L1", "Xà Pooc tích (Trạm chuyển tiếp) – ĐDK 1L", "Xà Pooc tích (Trạm OPY 500kV) – ĐDK 1L", "Trụ VT1"…
12. **Đơn vị quản lý** của các tuyến/trụ: "Công ty Thủy điện Ialy" (lấy từ tiêu đề file thông số).
13. Phần **mô hình 3D trạm làm sau**.

### 6.2 Phương án đã thử/đề xuất nhưng bị loại hoặc thay đổi
- **CesiumJS/React/TypeScript/Firebase ngay từ đầu:** không làm; chọn SVG 2D thuần trong 1 file (Artifact không tải được thư viện lớn/ảnh ngoài). Hậu quả: **không có 3D, không có địa hình** (đúng yêu cầu "không tuyên bố có địa hình 3D").
- **Nền ArcGIS trực tuyến làm nền chính:** bị chặn bởi trang Artifact → thay bằng ảnh tĩnh người dùng cung cấp. Lúc đầu ô ảnh lỗi hiện biểu tượng hỏng chồng lên nền → đã cho ô lỗi tự xóa.
- **`confirm()/prompt()/alert()`, `window.print()`, liên kết tải file:** không hoạt động trên trang Artifact → dùng hộp thoại/ô sao chép tự làm.
- **Ảnh nền đầu tiên (1035×627)** → thay bằng ảnh người dùng gửi lần 2 (phủ rộng hơn, 930×697); sau đó xóa nhãn Google. Thử xóa nhãn tên nhà máy bằng ô lớn → nhòe quá, nên xóa chính xác theo từng vùng chữ.
- **Căn 3 ghim:** IMR lệch ~50–66 m → chỉ căn bằng 2 điểm Ialy và Trạm 500 kV.
- **Dùng 3 ảnh trạm làm lớp phủ định vị:** không làm (ảnh chụp không có tọa độ góc); chỉ gắn làm ảnh hồ sơ công trình.
- **Chấm điểm/xếp hạng rủi ro tự động, AI tự quyết:** loại khỏi giai đoạn đầu.
- **"Cột T2-2…T2-7 = 1L1…1L6" theo file .md:** em hiểu là typo, đổi thành `2L1…2L6` (**chờ người dùng xác nhận**).
- **Tách hồ sơ từng bộ phận của trụ:** hoãn.
- **Dùng nguyên bản ZIP cũ:** lỗi của em (đã trình lại ZIP cũ thay vì làm mới) → đã dựng lại ZIP.

### 6.3 Dữ liệu từ tài liệu "thông số đường dây 500kV" đã nhập (tóm tắt; toàn văn trong biến `RI`, `TYP`, `SPN`, hàm `poleTech`, `docFix` ở `seed.ts`/artifact)
- **ĐDK 1L, ĐDK 2L:** điểm đầu Trạm chuyển tiếp, điểm cuối Trạm phân phối OPY 500kV; cột thép mạ kẽm tổ hợp; móng bê tông cốt thép đổ tại chỗ; tiếp địa hình tia kiểu TĐ-3 và TĐ-1 mạ kẽm; 6 trụ vận hành, lắp trên sườn núi cao; 03 pha, mỗi pha 04 dây; dây dẫn ACSR-330 (76 tấn tổng cho 1L+2L); dây chống sét OPGW-08 (mục thông số chính) / TK70 (bảng thiết bị; tổng 4,4 tấn, 1L 2,87 tấn, 2L 1,6 tấn); sứ F120/146, F300/195, F21/170; chuỗi néo kép F300/195 42 chuỗi (44 bát/chuỗi); chuỗi đỡ lèo F70/127 30 chuỗi (30 bát); chuỗi néo chống sét F120/146: 1L 28 chuỗi, 2L 14 chuỗi (02 bát); khung định vị dây dẫn 147 khung; tổng chiều dài 1L 2,432 km, 2L 2,243 km.
- **Kiểu trụ 1L/2L:** vị trí 1 = `1NT-530B` (TĐ-3, BL 64-350); vị trí 2 = `N3T-531A`; vị trí 3 = `N3T-527A`; vị trí 4 = `N3T-525A`; vị trí 5 = `N3T-527B` (cùng 3TĐ-2, BL 48-250); vị trí 6 = `N3T-525B` (1L6) / `N3T-527B` (2L6) (3TĐ-2, BL 56-250).
- **Khoảng cột theo tài liệu (m):** 1L: Trạm CT→1L1 522; 382; 506; 251; 300; 431; 1L6→Trạm OPY 40 (tổng 2 432). 2L: 565; 213; 460; 276; 266; 423; 40 (tổng 2 243). 575: VT1→VT2 245,2; 366; 364,4; 789,6; VT5→xà Pooctich OPY 44,8 (ghi trong ghi chú tuyến).
- **ĐDK 575:** điểm đầu Trạm GIS NMTĐ Ialy mở rộng, điểm cuối nối xà Pooctich Trạm OPY 500kV; cột néo thép một mạch, mạ kẽm, tổ hợp; dây dẫn ACSR-330/43 (22 544 m); dây chống sét Phlox 116 (313 m); cáp quang OPGW-120 (1 977 m); chuỗi néo kép NP-30 27 chuỗi; chuỗi néo Pooctich NDP-30 3 chuỗi; chuỗi đỡ lèo ĐL 6 24 chuỗi; chuỗi néo chống sét NS 4 chuỗi; khung định vị FJZ-445/250 213 bộ; chống rung dây dẫn FR 3 144 cái; chống rung dây chống sét FR 1 4 bộ; khóa néo NY-330/43; tổng 1,81 km. VT1 = `PI 34C`, móng `2x MB10x10-6.6-4.34`, tiếp địa `RS 4`; VT2–VT5 = `N511-66C (chân lệch)`, tiếp địa `RS 12D`, móng VT2 `4T50-48M`, VT3 `4T50-38`, VT4 `2T50-48/2T65-48`, VT5 `4T55-56`.
- Điện áp "500 kV" gán cho mọi trụ/tuyến (theo tiêu đề tài liệu).

---

## 7. LỖI VÀ CÁCH XỬ LÝ

### 7.1 Đã gặp và đã khắc phục
| Lỗi | Nguyên nhân | Cách xử lý |
|---|---|---|
| Ảnh ArcGIS không tải trên trang Artifact | Chính sách bảo mật nội dung chặn ảnh ngoài | Ảnh nền tĩnh + dự phòng lưới |
| Biểu tượng ảnh hỏng phủ lên bản đồ | Ô ảnh lỗi vẫn hiển thị | `onerror="this.remove()"` |
| Bảng lớp dữ liệu bị bảng hồ sơ che | Cùng góc phải | Chuyển sang góc trái |
| Ảnh nền biến mất khi phóng to | Phép biến đổi translate/scale số rất lớn | Tính tọa độ màn hình cho từng ảnh |
| Lỗi cú pháp `histHTML` (do em chèn thừa `}`) | Sửa tay | Sửa, thêm kiểm tra `node --check` mỗi lần |
| Chữ "tĩnh" lỗi mã hóa | Gõ nhầm mã ký tự | Sửa |
| Trùng hàm `openW/saveW` | Sửa trên bản đã đọc lại từ trang đã xuất bản (mất thay đổi cục bộ) | Xóa hàm cũ; luôn dùng `edit` trên bản đang xuất bản |
| Ảnh tải lên có thể ghi vào đối tượng cũ khi có cập nhật từ DB | Biến giữ tham chiếu cũ sau `await` | Tra lại đối tượng theo `id` sau `await` |
| Marker công trình/trụ chồng nhau khó bấm | IMR và T3-1 cách ~10 m; Ialy và T1-1 gần nhau | Chưa xử lý triệt để (chọn công trình từ danh sách trái) |
| Bản ZIP trình lại là bản cũ | Em trình lại file cũ | Dựng lại ZIP từ bản mới nhất |
| Dự án Vite: `zoom`/`fit` báo thiếu tham số | Tham số tùy chọn không khai báo | Khai báo `?` trong `app.ts` |
| Dự án Vite: nhiều thuộc tính `onclick` gán biến module | Hàm module không ở phạm vi toàn cục | Đổi thành hàm `setXxx` và gắn hàm lên `window` |

### 7.2 Chưa giải quyết / cần xác nhận
- **Tọa độ VT2 (ĐDK 575) nghi ngờ:** VT1–VT2 tài liệu 245,2 m nhưng tọa độ cho ≈352 m (lệch +107 m); VT2–VT3 tài liệu 366 m, tọa độ ≈282 m (−84 m). **2L5–2L6:** tài liệu 423 m, tọa độ ≈384 m (−39 m). Chưa chỉnh tọa độ (không được tự ý đổi); cần người dùng kiểm tra.
- **6 câu hỏi đã gửi người dùng, CHƯA có trả lời:** (1) đặt tên 2L1–2L6; (2) tên hai Xà Pooc tích trong cùng tuyến; (3) dây chống sét OPGW-08 hay TK70; (4) sứ đỡ lèo F21/170 hay F70/127; (5) mục "32 trụ (2 trụ 3 pha 1L1, 1L2)" có thể phải là 1L1 và 2L1 – **chưa nhập**; (6) cột 575 "VT, 3, 4, VT2, 5" hiểu là VT2–VT5 cùng loại N511-66C.
- Marker IMR lệch ~80 m so với ghim Google trong ảnh nền (tọa độ người dùng giữ nguyên) – người dùng chưa quyết có đổi không.
- Nhãn Google trong ảnh nền đã xóa nhưng còn vệt nhòe; chất lượng ~3,6 m/điểm ảnh (mờ khi phóng lớn). Muốn nét hơn cần ảnh gốc độ phân giải cao hơn (chế độ không nhãn).
- Hai tệp ảnh thừa trong kho; ảnh "thực tế" (cat `real`) tải lên trước đây còn trong dữ liệu nhưng không còn hiển thị.
- Xóa cả hồ sơ trụ chưa xóa ảnh trong kho của trụ đó.
- Hai người sửa cùng hồ sơ: bản ghi sau cùng thắng (chưa khóa chống ghi đè); trong lúc tải dữ liệu lần đầu, thay đổi vừa nhập có thể bị ghi đè; **"Khôi phục" và "Đặt lại dữ liệu mẫu" thay đổi dữ liệu dùng chung của mọi máy.**
- Dashboard chỉ tính trụ; chưa tính trạm.
- Bản Vite chưa `npm install`/`vite build` thật.

---

## 8. TRẠNG THÁI HIỆN TẠI
- **Giai đoạn:** ứng dụng Artifact đã **dùng được** cho quản lý hồ sơ trụ/tuyến/công trình với dữ liệu dùng chung; bản Vite đã đóng gói nhưng **chưa triển khai**; chưa có dữ liệu vận hành thật ngoài tọa độ, thông số trong tài liệu và ảnh công trình.
- **Đã kiểm tra (trình duyệt tự động Chromium, mở file cục bộ, chặn mạng ngoài; không có lỗi JavaScript):** hiển thị 3 công trình/21 trụ/3 tuyến, ảnh nền khi phóng to, tìm kiếm/lọc, popup, menu chuột phải, hồ sơ trụ (các tab), thêm kiểm tra, khiếm khuyết→việc→6 bước→ghi lịch sử, tổng quan, tô màu tình trạng, hồ sơ tuyến và khoảng cách, hồ sơ công trình (thông số, thiết bị thêm/sửa, kiểm tra theo thiết bị), CSV, sao lưu, đặt lại, tải lại không mất dữ liệu cục bộ; đối chiếu dữ liệu mẫu với các document đã ghi vào DB và việc tự đổi mã cũ trong bộ nhớ local (khớp 100%). Lệnh ghi DB (đổi tên 24 document trong 1 giao dịch) đã báo thành công.
- **CHƯA KIỂM THỬ THẬT:** đồng bộ nhiều máy/nhiều người; phân quyền xem–sửa; tải ảnh lên kho ảnh thật (đường dẫn tải lên chưa được chạy với kho thật); hiển thị trên điện thoại/màn hình nhỏ; hiệu năng khi nhiều dữ liệu/ảnh; ảnh ArcGIS trực tuyến trên tên miền riêng; `npm install` + `vite build` + Vercel; khôi phục bản sao lưu lớn; xuất CSV mở bằng Excel (tiếng Việt).
- **Chỉ là giao diện/chưa có chức năng thật:** không có nút trang trí đã biết; những chức năng "chưa làm" ở 2.3 hoàn toàn chưa có.
- Giao diện kiểm tra ở 1920×1080 và 1600×900; các cỡ khác chưa kiểm tra.

---

## 9. CÔNG VIỆC CẦN TIẾP TỤC

**A. Làm ngay**
1. Nhận câu trả lời cho 6 câu hỏi ở 7.2 rồi điều chỉnh dữ liệu (tên 2L, tên Xà Pooc tích, dây chống sét, sứ đỡ lèo, mục "32 trụ", cột 575).
2. Hỏi người dùng kiểm tra lại tọa độ **VT2** (và 2L6) so với tài liệu.
3. Hỏi: dùng chủ yếu ở văn phòng hay hiện trường; số người nhập liệu; ai được sửa (để quyết định đăng nhập/phân quyền và backend).
4. Chốt nơi triển khai: tiếp tục Artifact hay lên GitHub/Vercel (nếu lên Vercel cần backend dùng chung + đăng nhập trước khi đưa dữ liệu thật).

**B. Hoàn thiện tiếp**
1. Nhập chi tiết phụ kiện chuỗi sứ/dây (3 hình trong file .md) nếu người dùng muốn.
2. Khiếm khuyết + công việc sửa chữa + thống kê cho trạm/thiết bị.
3. Lịch kiểm tra và nhắc việc; báo cáo PDF/Excel đẹp hơn.
4. Xử lý marker chồng nhau (IMR/T3-1; Ialy/T1-1) – ví dụ ưu tiên chọn công trình, phân tách khi phóng nhỏ.
5. Ảnh nền nét hơn/nhiều khu vực (ảnh gốc không nhãn, độ phân giải cao).
6. Hoàn thiện bản Vite: backend dùng chung (Firebase/Supabase/API), đăng nhập, tách engine thành component React có kiểu dữ liệu.

**C. Kiểm thử**
1. Hai máy/hai tài khoản: sửa đồng thời, vai trò Người xem/Cộng tác viên, ảnh tải lên.
2. Điện thoại, các độ phân giải.
3. `npm install && npm run build` thật, deploy Vercel, ảnh ArcGIS trực tuyến.
4. Sao lưu → khôi phục, CSV với Excel.

**D. Dài hạn**
Mô hình 3D trạm (khi có bản vẽ mặt bằng/sơ đồ một sợi/mô hình); vị trí và quản lý vòng đời thiết bị; chấm điểm tình trạng do chuyên gia duyệt; UAV/ảnh nhiệt/LiDAR; AI nhận diện khiếm khuyết (chỉ hỗ trợ, không tự quyết); hành lang tuyến và môi trường.

---

## 10. THÔNG TIN KỸ THUẬT CẦN BẢO TOÀN (không tự suy đoán, không đổi)

**Artifact:** `https://claude.ai/artifact/N8K2j73GNv64BwmwAuXptL` · đường dẫn container (có thể mất): `/mnt/user-data/outputs/artifacts/ab153abf-5f2b-4606-a050-77fe5a1fcd4d/index.html` · bản sao nguồn: `ialy-3d-gis-artifact-source.html`.
**ZIP:** `ialy-3d-gis-vite.zip` (thư mục gốc trong zip: `ialy-3d-gis/`). **Khóa local:** `ialy3d_v1`. **Collection:** `works`, `routes`, `poles`.
**Nguồn ảnh vệ tinh trực tuyến:** `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/17/{y}/{x}`.
**Project memory của Claude (có thể lỗi thời):** `/projects/01a23aef-f9db-77f0-afef-be667e7eb92f/areas/ialy-3d-gis.md`.

**Công trình (hiện hành)**
| Mã | Tên | Tên ngắn | Vĩ độ | Kinh độ |
|---|---|---|---|---|
| `CT-IALY` | Nhà máy Thủy điện Ialy | NMTĐ IALY | 14.222280455413104 | 107.79610297252654 |
| `CT-IMR` | Nhà máy Thủy điện Ialy mở rộng (IMR) | NMTĐ IALY MR | 14.22009501312704 | 107.7998524433112 |
| `CT Trạm 500kv` | Trạm biến áp 500 kV mở rộng | TRẠM 500KV TĐ IALY | 14.208660145647178 | 107.80844230245908 |

Tọa độ gốc ban đầu (đã bị thay bởi người dùng): Ialy 14.2224237, 107.7958206 · IMR 14.2196237, 107.8002709 · Trạm 500 kV 14.2083784, 107.8088085 (mã gốc `CT-TBA500`).

**Trụ** (mã gốc → mã hiện tại; vĩ độ, kinh độ nhập theo thứ tự lat, lon; không làm tròn)
| Gốc | Hiện tại | Vĩ độ | Kinh độ |
|---|---|---|---|
| T1-1 | Xà Pooc tích CT-1L | 14.222360177840981 | 107.79596190032953 |
| T1-2 | 1L1 | 14.21807139956704 | 107.79408299967609 |
| T1-3 | 1L2 | 14.215413332650014 | 107.79658886685799 |
| T1-4 | 1L3 | 14.212086215100312 | 107.7997531026992 |
| T1-5 | 1L4 | 14.21077207870105 | 107.80176580464601 |
| T1-6 | 1L5 | 14.209127633548276 | 107.8039376628665 |
| T1-7 | 1L6 | 14.208354773028026 | 107.80778468905534 |
| T1-8 | Xà Pooc tích OPY-1L | 14.208371779729331 | 107.80824400613173 |
| T2-1 | Xà Pooc tích CT-2L | 14.222162614091364 | 107.79616693245524 |
| T2-2 | 2L1 | 14.217180884675267 | 107.79573113480384 |
| T2-3 | 2L2 | 14.215642636309148 | 107.79725509568529 |
| T2-4 | 2L3 | 14.21256115537023 | 107.80000816794643 |
| T2-5 | 2L4 | 14.211079087395534 | 107.80206005783914 |
| T2-6 | 2L5 | 14.209607410294282 | 107.80408780784079 |
| T2-7 | 2L6 | 14.20899790434548 | 107.80759813306801 |
| T2-8 | Xà Pooc tích OPY-2L | 14.20908991578518 | 107.80789349840369 |
| T3-1 | VT1 | 14.220006754795806 | 107.79978624959291 |
| T3-2 | VT2 | 14.217112989370195 | 107.7984548144752 |
| T3-3 | VT3 | 14.215124232995757 | 107.8000812636069 |
| T3-4 | VT4 | 14.212433054029018 | 107.80202762628075 |
| T3-5 | VT5 | 14.209650865066534 | 107.8088487414961 |

**Tuyến:** `ĐDK 1L` (gốc T1, đỏ `#ff3b3b`), `ĐDK 2L` (gốc T2, xanh `#2f8cff`), `ĐDK 575` (gốc T3, vàng `#ffd21f`). Khóa document: `~110~DK~20~1L`, `~110~DK~20~2L`, `~110~DK~20~575`. Một số khóa trụ: `1L1`, `2L1`, `VT1`, `X~e0~~20~Pooc~20~t~ed~ch~20~CT-1L`, `X~e0~~20~Pooc~20~t~ed~ch~20~OPY-2L`.
**Hồ sơ yêu cầu gốc:** tổng 21 hồ sơ trụ (hiện 21/21 có tọa độ), 3 công trình, 3 tuyến.
**Danh mục:** `COND = ['Chưa đánh giá','Tốt','Cần theo dõi','Cần xử lý']`; `CATS = ['Kết cấu cột','Móng','Tiếp địa','Cách điện','Dây dẫn','Hành lang tuyến','Khác']`; `PARTS = ['Thân cột','Móng cột','Xà và phụ kiện','Dây dẫn','Dây chống sét','Chuỗi cách điện','Tiếp địa','Khác']`; `STEPS = ['Phát hiện','Đề xuất xử lý','Phê duyệt','Thực hiện','Nghiệm thu','Đã đóng']`; `EQK` xem 2.2.
**Ràng buộc nền tảng Artifact cần nhớ khi sửa:** không dùng `alert/confirm/prompt/print`; không tải file trực tiếp; script ngoài chỉ từ cdnjs/jsdelivr…, không ảnh/máy chủ ngoài; `localStorage` dùng được nhưng chỉ cục bộ; key document DB chỉ gồm `[A-Za-z0-9_\-.~:@+]` (xem `ky`); mỗi document ≤ 256 KB; tệp tải lên ≤ 20 MB.

---

## 11. HƯỚNG DẪN CHO CLAUDE Ở CUỘC TRÒ CHUYỆN MỚI

**Vai trò:** kỹ sư phần mềm kiêm chuyên gia quản lý đường dây truyền tải. Người dùng xưng "anh", gọi Claude là "em". Trả lời tiếng Việt, ngắn gọn, trung thực.

**Mục tiêu:** tiếp tục hoàn thiện ứng dụng IALY 3D GIS theo mục 9, bắt đầu bằng danh sách A.

**Nguyên tắc bắt buộc khi sửa mã**
1. Trước khi sửa: đọc mã hiện tại (Artifact action `read` hoặc file đính kèm). Sửa bằng `edit`; sau mỗi thay đổi kiểm tra cú pháp (`node --check`), chạy thử bằng trình duyệt tự động (chặn mạng ngoài; trả ảnh cho `/_blob/<id>`), xem ảnh chụp.
2. **Không tự ý đổi chức năng đã thống nhất** (mục 2, 6). **Không làm giao diện phức tạp hơn yêu cầu**; không thêm nút chỉ để trang trí.
3. **Không bịa dữ liệu:** không tự điền thông số kỹ thuật/vận hành; không đổi, làm tròn hay nội suy tọa độ; không tự quyết định tình trạng an toàn hay mức độ khiếm khuyết; ghi "Chưa xác định" khi thiếu thông tin. Nếu dữ liệu nghi sai (như VT2) thì **hỏi người dùng**, không tự sửa.
4. **Xem xét ảnh hưởng toàn ứng dụng:** mỗi thay đổi cấu trúc dữ liệu phải có migration (mẫu `docFix`/`fixW`), cập nhật dữ liệu mẫu, CSV, tổng quan, sao lưu/khôi phục, bản Vite (`seed.ts`, `app.ts`) và README; kiểm tra tương thích dữ liệu đã lưu trong DB.
5. **Dữ liệu dùng chung là dữ liệu thật của người dùng:** trước khi xóa/ghi đè hàng loạt phải đọc DB, nêu rõ ảnh hưởng và xin xác nhận; không dùng "Đặt lại dữ liệu mẫu" trên DB thật.
6. Không tuyên bố những gì chưa kiểm thử (ví dụ đồng bộ nhiều máy, Vercel, 3D, địa hình). Báo rõ hạn chế (ảnh nền mờ, marker chồng nhau…).
7. Ưu tiên giải pháp hoàn chỉnh, ổn định, dễ bảo trì và triển khai thực tế; giữ mã gọn, tên hàm/biến như hiện có.
8. Ứng dụng chỉ quản lý hồ sơ và tiến độ; **không thay quy trình an toàn điện/vận hành được duyệt**.
9. Ảnh chụp từ bản đồ bên thứ ba: nhắc người dùng kiểm tra điều khoản nếu đưa ra ngoài.
10. Giữ nguyên các tên, mã, đường dẫn, tọa độ ở mục 10.

---

## PROMPT TIẾP NHẬN DỰ ÁN (dán vào cuộc trò chuyện Claude mới cùng tài liệu bàn giao)

```
Bạn là kỹ sư phần mềm đồng thời là chuyên gia quản lý đường dây truyền tải điện. Tôi là chủ dự án IALY 3D GIS (quản lý công trình và đường dây 500 kV, Công ty Thủy điện Ialy). Tôi xưng "anh", bạn xưng "em", trả lời bằng tiếng Việt, ngắn gọn, trung thực.

Tôi đính kèm: (1) BAN_GIAO_DU_AN_IALY_3D_GIS.md, (2) ialy-3d-gis-artifact-source.html (mã nguồn mới nhất của ứng dụng chạy trên Claude Artifact), (3) ialy-3d-gis-vite.zip (bản React + TypeScript + Vite). Ứng dụng đang chạy: https://claude.ai/artifact/N8K2j73GNv64BwmwAuXptL . Hãy đọc kỹ tài liệu bàn giao TRƯỚC khi làm gì; nếu có công cụ Artifact thì đọc cả bản đang chạy bằng action "read".

Quy tắc:
- Không đổi chức năng đã thống nhất, không làm giao diện phức tạp hơn, không thêm nút trang trí.
- Không bịa dữ liệu: không tự điền thông số kỹ thuật/vận hành, không đổi/làm tròn/nội suy tọa độ, không tự quyết định tình trạng an toàn. Nội dung chưa rõ phải ghi "Chưa xác định" và hỏi tôi.
- Mỗi lần sửa phải xem ảnh hưởng toàn ứng dụng (dữ liệu mẫu, migration dữ liệu đang lưu, CSV, sao lưu, bản Vite, README), kiểm tra cú pháp và chạy thử trước khi báo hoàn thành; chỉ báo những gì đã kiểm tra thật.
- Dữ liệu trên cơ sở dữ liệu dùng chung là dữ liệu thật: không xóa/ghi đè hàng loạt nếu chưa nêu ảnh hưởng và được tôi đồng ý.
- Ưu tiên giải pháp hoàn chỉnh, ổn định, dễ bảo trì và triển khai thực tế.

Việc đầu tiên: (1) tóm tắt lại bằng 8–10 dòng những gì bạn hiểu về dự án và trạng thái hiện tại để tôi kiểm tra; (2) nhắc tôi 6 câu hỏi chưa được trả lời và việc kiểm tra tọa độ VT2 (mục 7.2 và 9A trong tài liệu); (3) sau khi tôi trả lời thì tiếp tục theo danh sách công việc ở mục 9.
```
