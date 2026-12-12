# Kiến Trúc Hệ Thống (System Architecture)

Hệ thống được thiết kế theo mô hình **Microservices Architecture** kết hợp **Event-Driven Architecture (EDA)** nhằm đảm bảo tính độc lập, khả năng mở rộng quy mô linh hoạt (scalability) và độ chịu lỗi cao cho chuỗi F&B đa chi nhánh.

---

## 1. Sơ đồ Kiến trúc Tổng thể (Overall System Architecture)

```mermaid
graph TB
    %% Client Layer
    subgraph Clients ["Lớp Ứng Dụng Người Dùng (Client Layer)"]
        CW["Customer Web (Mobile QR / Port 5174 / Vercel)<br/>- Nhận diện bàn sessionStorage (?tableId=)<br/>- Theo dõi duyệt đơn Realtime & Món đã gọi"]
        POS["POS Web (Port 5175 / Vercel)<br/>- Thu ngân / Tạo & In tem QR Bàn 80mm<br/>- Duyệt đơn QR chống đơn ảo (WAITING_CONFIRM)<br/>- Ca làm việc động & Đối soát két<br/>- Kiosk Chấm công AI (@vladmandic/face-api)"]
        KDS["KDS Web (Port 5173)<br/>- Màn hình Bếp điều phối Realtime"]
    end

    %% External Services
    subgraph External ["Dịch Vụ Bên Ngoài (Third-party)"]
        PayOS["Cổng Thanh Toán PayOS (VietQR)"]
        Cloudinary["Cloudinary Cloud Storage<br/>(Folder: pos_n70/products)"]
        Gemini["Google Gemini API (@google/genai)<br/>(gemini-3.5-flash-lite / 3.1-flash-lite / 3.8-flash)"]
    end

    %% API Gateway Layer
    subgraph Gateway ["Cổng Điều Phối (API Gateway Layer)"]
        GW["API Gateway (Port 3000)<br/>- Global JWT AuthGuard & RBAC RolesGuard<br/>- Multer Multipart Upload Proxy<br/>- PayOS Controller & Webhooks"]
    end

    %% Message Broker
    subgraph Broker ["Hạ Tầng Tin Nhắn (Message Broker)"]
        RMQ{{"RabbitMQ Broker (Port 5672 / 15672)<br/>(Exchanges & Queues)"}}
    end

    %% Microservices Layer
    subgraph Services ["Lớp Dịch Vụ Nghiệp Vụ (Microservices Layer)"]
        AS["Auth Service (Port 3001)<br/>(Bcrypt, JWT, RBAC)"]
        PS["Product Service (Port 3002)<br/>- Categories, Toppings, Products<br/>- Cloudinary Image Upload & Auto-Seed"]
        OS["Order Service (Port 3004)<br/>- Order Lifecycle & Table Consolidate<br/>- Quỹ tiền mặt (Cash Flow & Shift Summary)<br/>- Quản lý Ca động (Shift Management)<br/>- Nhân sự & Chấm công Sinh trắc học (Employee & Attendance)<br/>- Socket.IO Realtime Gateway"]
        IS["Inventory Service<br/>- Recipe (BOM) & COGS<br/>- Multi-Branch Stock & Auto Deduct/Restore"]
        BS["Branch Service (Port 3003)<br/>- Quản lý Chuỗi Chi nhánh & Wi-Fi in Bill<br/>- Quản lý Bàn ăn & Auto-Seed"]
        RS["Reporting & AI Service (Port 3005)<br/>- Tổng hợp KPI, COGS, Excel<br/>- Trợ lý AI Google Gemini & Cache"]
    end

    %% Database Layer
    subgraph Databases ["Lớp Dữ Liệu Bền Vững (Database-per-Service: Local Docker / Neon Cloud Serverless)"]
        DB1[("Auth DB<br/>(PostgreSQL 5432 / Neon)")]
        DB5[("Product DB<br/>(PostgreSQL 5434 / Neon)<br/>Categories, Toppings, Products")]
        DB2[("Order DB<br/>(PostgreSQL 5435 / Neon)<br/>Orders, Expenses, Shifts,<br/>Employees, Attendances")]
        DB3[("Inventory DB<br/>(PostgreSQL 5436 / Neon)<br/>Ingredients, Stocks, Recipes, Transactions")]
        DB4[("Branch DB<br/>(PostgreSQL 5437 / Neon)<br/>branches, branch_tables")]
        DB6[("Reporting DB<br/>(PostgreSQL 5438 / Neon)<br/>report_snapshots, ai_report_cache")]
    end

    %% Client Interactions
    CW -->|"HTTP REST (Get Menu, Create QR Order, Active Orders)"| GW
    POS -->|"HTTP REST (Menu CRUD + Upload, Confirm QR, Order, Pay)"| GW
    KDS -->|"HTTP REST (Update Item Status)"| GW

    %% Realtime WebSocket
    OS -.->|"Socket.IO (NEW_ORDER_CREATED)"| KDS
    OS -.->|"Socket.IO (QR_ORDER_PENDING, ITEM_READY, order:paid)"| POS
    OS -.->|"Socket.IO (QR_ORDER_UPDATED, table:completed)"| CW
    OS -.->|"Socket.IO (QR_ORDER_UPDATED, table:completed)"| POS

    %% External Integrations
    GW <-->|"Tạo VietQR & Nhận Webhook"| PayOS
    PS <-->|"Upload Stream / Auto-Seed Image"| Cloudinary
    RS <-->|"AI Summary & Copilot Chat"| Gemini

    %% Gateway to Microservices (RPC via RabbitMQ)
    GW <-->|"RabbitMQ RPC (auth_queue)"| AS
    GW <-->|"RabbitMQ RPC (product_queue)"| PS
    GW <-->|"RabbitMQ RPC (branch_queue)"| BS
    GW <-->|"RabbitMQ RPC (order_queue)"| OS
    GW <-->|"RabbitMQ RPC (inventory_queue)"| IS
    GW <-->|"RabbitMQ RPC (reporting_queue)"| RS

    %% Event Pub/Sub & Cross-Service RPC
    OS -.->|"Event: order.deduct_stock / restore_stock / adjust_stock"| RMQ
    RMQ -.->|"Consume Event"| IS
    RS <-->|"RPC: get_orders, get_recipes, get_branches"| RMQ

    %% Database Connections
    AS --> DB1
    OS --> DB2
    IS --> DB3
    BS --> DB4
    PS --> DB5
    RS --> DB6
```

---

## 2. Database-per-Service Pattern & Persistent Storage

Hệ thống áp dụng triệt để nguyên lý **Database-per-Service**: mỗi Microservice quản lý toàn quyền một cơ sở dữ liệu PostgreSQL độc lập, ngăn chặn hoàn toàn việc join bảng xuyên service hay vi phạm tính đóng gói.

### Cơ chế Named Persistent Volumes trong Docker
Nhằm giải quyết triệt để rủi ro mất dữ liệu khi container bị dừng hoặc dựng lại (`docker compose down` / `docker compose up -d --build`), toàn bộ cơ sở dữ liệu và message broker được gắn với các **Named Volumes** bền vững tại `docker-compose.yml`:

| Dịch vụ Container | Cổng Host | Named Volume | Đường dẫn Mount trong Container | Thực thể chính (Core Entities) |
| :--- | :--- | :--- | :--- | :--- |
| `fnb_postgres_auth` | `5432` | `postgres_auth_data` | `/var/lib/postgresql/data` | `users` (credentials, roles, branchId) |
| `fnb_postgres_product`| `5434` | `postgres_product_data` | `/var/lib/postgresql/data` | `products`, `categories`, `product_sizes`, `toppings`, `branch_product_availabilities` |
| `fnb_postgres_order` | `5435` | `postgres_order_data` | `/var/lib/postgresql/data` | `orders`, `order_items`, `order_item_toppings`, `payments`, `expenses`, `shifts`, `employees` (face vectors 128D), `attendances` |
| `fnb_postgres_inventory`| `5436` | `postgres_inventory_data` | `/var/lib/postgresql/data` | `ingredients`, `branch_stocks`, `recipes`, `recipe_items`, `stock_transactions` |
| `fnb_postgres_branch` | `5437` | `postgres_branch_data` | `/var/lib/postgresql/data` | `branches`, `branch_tables` |
| `fnb_postgres_reporting`| `5438` | `postgres_reporting_data` | `/var/lib/postgresql/data` | `report_snapshots`, `ai_report_cache` |
| `fnb_rabbitmq` | `5672`, `15672`| `rabbitmq_data` | `/var/lib/rabbitmq` | Message queues, exchanges, bindings |

> [!NOTE]
> **Chuẩn hóa thông số kết nối Database-per-Service:**
> - **Host:** `localhost` (khi kết nối ngoài container) hoặc tên service (khi kết nối trong mạng Docker).
> - **Username:** `postgres` | **Password:** `password`
> - Mọi container CSDL đều có database mang tên tương ứng (`auth_db`, `product_db`, `order_db`, `inventory_db`, `branch_db`, `reporting_db`).
> - Hỗ trợ mở kết nối đồng thời qua các công cụ GUI như **VS Code Database Client extension**, **DBeaver**, **Navicat**, hoặc **pgAdmin**.

---

## 3. Kiến Trúc Hướng Sự Kiện & Tính Toàn Vẹn (Event-Driven & SAGA)

Nhằm tối ưu thời gian phản hồi cho các giao dịch tại quầy thu ngân (POS) và giảm độ trễ cho người dùng:
1. **Giao tiếp Bất đồng bộ (Pub/Sub):** Khi một đơn hàng hoàn tất thanh toán (`status = COMPLETED`), `order-service` phát sự kiện `order_completed` lên RabbitMQ exchange rồi trả về kết quả ngay cho POS mà không cần chờ kho phản hồi.
2. **Transaction Rollback tại Inventory Service:**
   - `inventory-service` nhận sự kiện `order_completed` và mở một **TypeORM Database Transaction** thông qua `QueryRunner`.
   - Với từng sản phẩm trong đơn, hệ thống tra cứu công thức định mức (`Recipe`) theo đúng `size` và `toppings`.
   - Nếu số lượng nguyên liệu trong kho đủ đáp ứng, hệ thống ghi nhận trừ kho (`quantity - required`) và chốt giao dịch (`commitTransaction`).
   - Nếu bất kỳ nguyên liệu nào không đủ tồn kho, toàn bộ giao dịch được hoàn tác tự động (`rollbackTransaction`) và phát cảnh báo kiểm kho, bảo vệ toàn vẹn dữ liệu. Cơ chế này đã được xác thực qua bộ Jest Unit Tests độc lập.

---

## 4. Socket.IO Realtime Gateway & Phân Tách Chi Nhánh (Room Isolation)

Order Service tổ chức một WebSocket Server độc lập lắng nghe tại cổng `3004`:
- **Room Isolation (`joinBranchRoom`):** Khi POS Web, KDS Web hoặc Customer Web khởi chạy, ứng dụng gửi sự kiện `joinBranchRoom(branchId)`. Socket Server sẽ đưa client vào room riêng biệt (ví dụ: `branch_1`, `branch_2`).
- **Phân phối sự kiện đúng địa chỉ:**
  - Đơn hàng khách quét QR tại bàn chi nhánh 1 gửi sự kiện `QR_ORDER_PENDING` tới quầy thu ngân POS của chi nhánh 1 để kiểm duyệt chống đơn ảo.
  - Khi thu ngân xác nhận đơn QR (hoặc tạo đơn trực tiếp tại POS), hệ thống kích hoạt thông báo chế biến trên màn hình KDS của chi nhánh 1 (`NEW_ORDER_CREATED`) đồng thời báo `QR_ORDER_UPDATED` về màn hình điện thoại khách hàng.
  - Món hoàn thành tại bếp chi nhánh 1 chỉ kích hoạt âm báo và Toast nổi trên POS của chi nhánh 1 (`ITEM_READY`).
  - Đơn hàng thanh toán thành công qua PayOS chỉ gửi tín hiệu `order:paid` tới quầy thu ngân của chi nhánh đó.
  - Khi thu ngân xác nhận thanh toán bàn tại POS, `order-service` phát sự kiện `table:completed` (kèm `branchId`, `tableId`, `orderId`) tới toàn room: Customer Web tại bàn đó lập tức đóng modal món đã gọi, xóa giỏ hàng và giải phóng bàn; đồng thời POS Web cập nhật sơ đồ bàn về trạng thái Bàn trống.

---

## 5. Mô Hình Bảo Mật: Stateless JWT & Phân Quyền Vai Trò (RBAC)

API Gateway đóng vai trò chốt chặn kiểm soát truy cập (Single Entry Guard):
1. **Xác thực Stateless JWT & Các Endpoint Công cộng (@Public):** Mọi request (trừ các endpoint `@Public`) đều phải gửi kèm Header `Authorization: Bearer <token>`. Gateway ủy quyền giải mã token sang `auth-service` qua RabbitMQ pattern `{ cmd: 'validate_token' }`.
   - **Cơ chế Ngoại lệ cho Kiosk Chấm công (@Public):** Các endpoint `POST /attendances/check-in`, `POST /attendances/check-out` và `GET /employees` được gắn decorator `@Public()`. `JwtAuthGuard` và `RolesGuard` cho phép các luồng này thực thi tự do mà không bắt buộc có Bearer Token, giúp nhân viên có thể chấm công sinh trắc học ngay từ Màn hình Đăng nhập (Login Screen). Nếu client có truyền token (khi đã login), Guard vẫn tự động trích xuất thông tin người dùng (`req.user`) để lấy `branchId` và `role`.
2. **Phân quyền dựa trên vai trò (RBAC RolesGuard):** Hệ thống phân định 5 nhóm vai trò cụ thể:
   - `ADMIN`: Toàn quyền quản trị hệ thống, chuỗi chi nhánh và tài khoản.
   - `MANAGER`: Quản lý kho, nhân sự và đơn hàng trong phạm vi chi nhánh phụ trách.
   - `CASHIER`: Thu ngân tại quầy POS, xử lý tạo đơn, chiết khấu và hoàn tất thanh toán.
   - `KITCHEN`: Nhân viên bếp thao tác cập nhật trạng thái món trên KDS Web.
   - `WAITER`: Nhân viên phục vụ hỗ trợ gọi món và chăm sóc khách tại bàn.
   - Nếu tài khoản không thuộc danh sách `@Roles(...)` được phép trên controller, Gateway trả về mã lỗi `403 Forbidden` ngay tức thì (bỏ qua kiểm tra nếu endpoint là `@Public`).

---

## 6. Cơ Chế Quản Lý Quỹ Tiền Mặt Vận Hành Tức Thời (Operational Cash Flow Architecture)

Nhằm đáp ứng yêu cầu kiểm soát tài chính minh bạch, ngăn chặn thất thoát tiền mặt và hỗ trợ quy trình bàn giao ca trực tiếp tại quầy thu ngân (POS Cash Drawer Handover), hệ thống triển khai kiến trúc dòng tiền vận hành (Operational Cash Flow) tức thời tại `order-service` và `pos-web`:

### 6.1. Sơ đồ Luân chuyển Dòng tiền tại Quầy (Cash In / Cash Out Flow)

```mermaid
flowchart TD
    subgraph ShiftStart ["1. Mở Ca Làm Việc"]
        SC["Thu ngân chọn ca: Ca 1 hoặc Ca 2"] --> IC["Nhập Tiền đầu ca nhận bàn giao: initialCash"]
        IC --> SS["Lưu pos_shift vào LocalStorage & Quản lý State"]
    end

    subgraph Operations ["2. Vận Hành Trong Ca"]
        SALE_CASH["Bán hàng Thu Tiền mặt"] -->|"Cash In (+totalCash)"| DRAWER[("Két Tiền Mặt Vật Lý Tại Quầy")]
        SALE_BANK["Bán hàng Chuyển khoản VietQR (PayOS)"] -->|"Chuyển thẳng (+totalBankTransfer)"| BANK[("Tài Khoản Ngân Hàng Napas 247")]
        EXP["Chi tiền mặt khẩn cấp (Mua đá, chanh, đồ dùng)"] -->|"Cash Out (-totalExpense)"| DRAWER
        EXP -->|"POST /orders/expenses"| EXP_DB[("Bảng expenses trong Order DB")]
    end

    subgraph ShiftClose ["3. Báo Cáo Kết Ca & Bàn Giao"]
        DRAWER -->|"Đối soát tiền két thực tế"| SUMMARY["ShiftSummaryModal"]
        EXP_DB -->|"GET /orders/shift-summary"| SUMMARY
        BANK -->|"Đối chiếu tổng chuyển khoản"| SUMMARY
        
        SUMMARY --> CALC["Chốt két: closingCash = initialCash + totalCash - totalExpense"]
        SUMMARY --> REV["Doanh thu ca: totalRevenue = totalCash + totalBankTransfer"]
        CALC --> PRINT["In Phiếu Bàn Giao Kết Ca 80mm qua Hidden Iframe"]
    end

    SS --> SALE_CASH
    SS --> EXP
```

### 6.2. Các Nguyên Tắc Nghiệp Vụ Tài Chính Cốt Lõi
1. **Tiền đầu ca nhận bàn giao (`initialCash` - Opening Cash):**
   - Thu ngân nhận két từ ca trước với lượng tiền mặt lẻ nhất định dùng để thối lại cho khách.
   - Số tiền này được nhập tại `ShiftSelectModal` qua bộ gõ Input Mask mượt mà và lưu vào phiên ca `pos_shift`.
2. **Tính độc lập giữa Doanh thu và Dòng tiền két (Sales Revenue vs. Cash Drawer Balance):**
   - **Doanh thu bán hàng ca trực:** $\text{totalRevenue} = \text{totalCash} + \text{totalBankTransfer}$. Doanh thu phản ánh đúng giá trị hàng hóa đã bán ra, tuyệt đối **không bị trừ** bởi các khoản chi tiêu vận hành.
   - **Tiền mặt trong két thực tế bàn giao:** $\text{closingCash} = \text{initialCash} + \text{totalCash} - \text{totalExpense}$. Khoản chi tiền mặt (`totalExpense`) là chi phí vận hành (OPEX), trực tiếp làm giảm lượng tiền mặt vật lý nằm trong két nhưng không làm giảm doanh số bán hàng.
3. **Quản lý Phiếu chi tiền mặt (`ExpenseModal.tsx` & `Expense` Entity):**
   - Mọi khoản trích tiền mặt từ két (mua đá cây, nước ngọt, phụ phẩm khẩn cấp) đều phải được tạo phiếu chi với lý do và người nhận rõ ràng.
   - Hỗ trợ in tức thời **Phiếu chi tiền mặt 80mm** (Cash Out Voucher) có đầy đủ chữ ký của Người nhận tiền và Người lập phiếu để kẹp vào két lưu trữ chứng từ đối soát.

### 6.3. Luồng Tương tác UI trên `pos-web`
1. **Top Header Siêu Tinh Gọn:**
   - Xóa bỏ hoàn toàn chữ logo "N70 POS", đưa nút menu ☰, tab "Bán hàng", nút Badge "Đơn tạm tính" và nút Badge **"Duyệt đơn QR"** lên vị trí khởi đầu góc trái.
   - Nút Badge "Đơn tạm tính" hiển thị số lượng hóa đơn lưu tạm hiện tại; khi có đơn ($N > 0$), badge số tự động kích hoạt hiệu ứng `animate-pulse` trên nền xanh dương đậm `bg-blue-600 text-white`. Tương tự, khi có khách quét QR gửi đơn mới, nút **"Duyệt đơn QR (M)"** nổi bật tông vàng hổ phách `bg-amber-500 text-white` kèm `animate-pulse` để thu ngân xác nhận ngay.
   - Chuyển toàn bộ thông tin chi nhánh, tên người dùng và badge ca trực ra khỏi Top Header vào Side Drawer, giúp thanh Top Header thoáng đãng và giảm tải nhận thức cho thu ngân.
   - Góc phải duy trì: Nút 1-chạm *"⏰ Chấm công Kiosk"*, Trạng thái mạng *"Connected"*, Chuông thông báo bếp và Nút Đăng xuất.
2. **Thanh Trượt Side Menu Drawer (`SideMenuDrawer`):**
   - Được kích hoạt từ nút icon menu vuông bo góc (`w-10 h-10`) ở góc trái Header, trượt mượt mà từ mép trái màn hình (`w-80`, backdrop mờ, phím Escape đóng nhanh):
     - **Profile & Session Card (Header Drawer):** Thiết kế nổi bật trên nền gradient xanh CukCuk `from-blue-600 via-blue-700 to-sky-600`, nút đóng `[✕]`, avatar tròn, tên hiển thị in đậm, chi nhánh hoạt động và badge ca trực hiện tại kèm icon đồng hồ (hỗ trợ nhấp để đổi ca làm việc).
     - **Thân Drawer (Body):**
       - 📋 **Lịch sử đơn hàng:** Xem các đơn hàng trong ca trực hiện tại.
       - 📄 **Hóa đơn tạm tính:** Xem và quản lý các đơn đang lưu tạm; hiển thị badge số lượng đơn.
       - 📊 **Báo cáo kết ca (`ShiftSummaryModal`):** Hiển thị thống kê tài chính, tiền chi, bảng kê phiếu chi và in Phiếu kết ca 80mm.
       - 💸 **Tạo phiếu chi tiền mặt (`ExpenseModal`):** Tạo phiếu chi kèm in hóa đơn nhiệt 80mm; biểu mẫu trắng sạch không placeholder gây nhiễu.
       - ⏰ **Chấm công nhân viên (Kiosk):** Kích hoạt Kiosk nhận diện khuôn mặt trực tiếp từ Drawer.
       - Nhóm **Quản trị hệ thống** (Quản lý kho, Quản lý ca làm việc, Quản lý Nhân sự & Bảng Công) với phân quyền `ADMIN` và `MANAGER`.
     - **Footer Drawer:** Nút Đăng xuất hệ thống an toàn và thông tin phiên bản `N70 POS v1.0`.
3. **Kỹ thuật In nhiệt 80mm qua Hidden Iframe:**
   - Để tránh xung đột với các class ẩn của Single Page Application (`@media print { #root { display: none !important; } }`), các chức năng in (Phiếu chi, Phiếu kết ca) đều sử dụng một **thẻ iframe ẩn độc lập** được tạo động trong DOM, nạp HTML/CSS in nhiệt chuyên dụng khổ 80mm, kích hoạt lệnh `window.print()` và tự động hủy sau khi in xong. Giải pháp này đảm bảo tính ổn định tối đa trên mọi trình duyệt Chromium và máy in nhiệt POS thông dụng.

### 6.4. Kiến Trúc Quản Lý Hóa Đơn Tạm Tính (Hold / Draft Orders Architecture)

Nhằm giải tỏa áp lực hàng đợi tại quầy thu ngân trong giờ cao điểm khi khách hàng chưa quyết định xong giỏ hàng, hệ thống xây dựng cơ chế quản lý hóa đơn tạm tính chạy độc lập phía Client (Local State Persistence):

```mermaid
graph LR
    subgraph OrderPanel ["OrderPanel.tsx (Chân Giỏ Hàng)"]
        BTN_HOLD["Nút [💾 Lưu tạm]<br/>(Disabled khi giỏ rỗng)"]
    end

    subgraph StateManagement ["Tầng Context & Local Storage"]
        H_CTX["HeldOrdersContext.tsx<br/>- generateCode: #TAM-01, #TAM-02...<br/>- saveHeldOrder()<br/>- removeHeldOrder()<br/>- clearAllHeldOrders()"]
        LOCAL_STORAGE[("localStorage<br/>pos_held_orders")]
        CART_CTX["CartContext.tsx<br/>- loadOrderToCart()<br/>- clearCart()"]
    end

    subgraph HeaderUI ["Top Header & Drawer"]
        BADGE["Header.tsx<br/>[📄 Đơn tạm tính (N)]<br/>(animate-pulse khi N > 0)"]
        DRAWER["HeldOrdersDrawer.tsx<br/>(Slide-over từ cạnh phải w-96)<br/>- Chi tiết món & Tổng tiền xanh<br/>- Nút [↩ Phục hồi đơn]<br/>- Nút [🗑 Xóa đơn] / [Hủy tất cả]"]
    end

    BTN_HOLD -->|"Bấm Lưu tạm"| H_CTX
    H_CTX -->|"Snapshot & Tăng mã"| LOCAL_STORAGE
    H_CTX -->|"Làm sạch giỏ"| CART_CTX
    H_CTX -.->|"Cập nhật N"| BADGE
    BADGE -->|"Bấm mở"| DRAWER
    DRAWER -->|"Xác nhận Phục hồi"| CART_CTX
    DRAWER -->|"Xóa đơn sau phục hồi"| H_CTX
```

1. **Thành phần Dữ liệu Đơn Tạm (`HeldOrder` Interface):**
   - `id`: Chuỗi UUID duy nhất nhận diện phiên lưu tạm.
   - `code`: Mã định danh ngắn gọn dạng `#TAM-01`, `#TAM-02` tự động tăng dần theo ngày.
   - `createdAt`: Chuỗi thời gian lưu tạm định dạng `HH:mm:ss`.
   - `orderType`: Loại đơn hàng (`DINE_IN` hoặc `TAKE_AWAY`).
   - `tableId`: Số bàn (nếu là đơn tại bàn).
   - `items`: Mảng snapshot chi tiết toàn bộ món trong giỏ (`productId`, `productName`, `size`, `quantity`, `price`, `toppings`, `note`).
   - `subtotal`: Tổng tiền tạm tính trước chiết khấu.
   - `discountType`: Kiểu chiết khấu (`PERCENT` hoặc `AMOUNT`).
   - `discountInput`: Giá trị người dùng nhập vào ô chiết khấu.
   - `discountAmount`: Số tiền giảm trừ thực tế.
   - `finalTotal`: Số tiền thanh toán cuối cùng sau chiết khấu.
   - `note`: Ghi chú chung của đơn hàng.

2. **Cơ chế Bảo vệ Giỏ hàng Khi Phục hồi (Safe Cart Overwrite Protection):**
   - Khi thu ngân bấm `[ ↩ Phục hồi đơn ]`, component `HeldOrdersDrawer` kiểm tra xem giỏ hàng hiện tại có chứa món hay không (`cart.items.length > 0`).
   - Nếu có, hệ thống bật modal xác nhận cảnh báo: *"Giỏ hàng hiện tại đang có món. Bạn có chắc chắn muốn ghi đè bằng đơn tạm này?"*.
   - Chỉ khi người dùng xác nhận "Đồng ý", `CartContext.loadOrderToCart()` mới ghi đè giỏ hàng và đồng thời `HeldOrdersContext.removeHeldOrder()` loại bỏ đơn tạm đó khỏi danh sách chờ, tránh tình trạng mất đơn hoặc trùng lặp dữ liệu ngoài ý muốn.

---

## 7. Kiến Trúc Quản Lý Nhân Sự & Chấm Công Sinh Trắc Học AI (Biometric Attendance Architecture)

Nhằm giải quyết triệt để vấn nạn chấm công hộ (buddy punching) và tự động hóa quy trình quản trị ca kíp tại quầy, hệ thống triển khai giải pháp thị giác máy tính Client-side AI kết hợp mô hình dữ liệu tập trung tại `order-service`.

### 7.1. Sơ đồ Luồng Kiosk Chấm công Sinh trắc học Thời gian thực

```mermaid
flowchart TD
    subgraph ClientPOS ["Kiosk POS Quầy (@vladmandic/face-api)"]
        CAM["Webcam Stream (Lật gương scaleX(-1))"] --> DETECT["SSD MobileNet V1: Phát hiện khuôn mặt (200ms/frame)"]
        DETECT --> LANDMARK["68 Face Landmarks: Căn chỉnh tọa độ mắt, mũi, miệng"]
        LANDMARK --> EMBED["Face Recognition ResNet-34: Trích xuất vector đặc trưng 128D"]
        
        STAFF_SEL["Nhân viên chọn Mã NV (VD: NV01)"] --> CACHE_VEC["Nạp Vector Mẫu 128D từ Database"]
        
        EMBED --> MATCH{"Tính khoảng cách Euclid d = sqrt(sum((A_i - B_i)^2))"}
        CACHE_VEC --> MATCH
        
        MATCH -->|"d < 0.500"| PASS["Xác thực chính chủ thành công<br/>- Vẽ khung XANH<br/>- Hiển thị nhãn xuôi chiều (Un-mirrored)<br/>- Mở khóa nút Vào ca / Tan ca"]
        MATCH -->|"d >= 0.500"| FAIL["Khuôn mặt không khớp<br/>- Vẽ khung ĐỎ<br/>- Khóa nút Vào ca / Tan ca<br/>- Chặn đứng chấm công hộ"]
        
        PASS --> ACTION["Nhân viên bấm Vào ca (Check-in) hoặc Tan ca (Check-out)"]
        ACTION --> CAPTURE["Chụp Snapshot Frame ảnh Base64 đối soát"]
    end

    subgraph BackendGateway ["API Gateway & Order Service"]
        CAPTURE -->|"POST /attendances/check-in hoặc check-out"| GW["API Gateway (Port 3000)"]
        GW -->|"RabbitMQ RPC: attendance_check_in / attendance_check_out"| OS["Order Service (Port 3004)"]
        
        OS --> CHECK_SHIFT{"Truy vấn ca chuẩn (Shift) đang diễn ra"}
        CHECK_SHIFT --> CALC_STATUS["So sánh giờ vào ca với (startTime + gracePeriodMinutes)<br/>-> Trạng thái ON_TIME hoặc LATE"]
        CHECK_SHIFT --> CALC_HOURS["Tan ca: workingHours = (checkOutAt - checkInAt) / 3.6e6"]
        
        CALC_STATUS --> SAVE_ATT[("Lưu bảng attendances trong order_db")]
        CALC_HOURS --> SAVE_ATT
    end
```

### 7.2. Vị trí Lưu trữ Vector Sinh trắc học & Snapshot Đối soát trong `order_db`
- **Vector khuôn mặt 128 chiều (`Employee.faceDescriptor`):**
  - Lưu trữ dưới dạng cột kiểu `jsonb` trong bảng `employees` của `order_db`.
  - Chứa đúng 128 số thực float tương ứng với biểu diễn toán học chuẩn của không gian Euclid từ ResNet-34.
  - Khi ứng dụng POS khởi động hoặc mở Kiosk, danh sách nhân viên cùng vector này được nạp vào bộ nhớ RAM của trình duyệt, cho phép so khớp 1:1 tức thời mà không cần gọi API tính toán lên server.
- **Snapshot ảnh chụp đối soát (`Attendance.checkInPhoto`, `Attendance.checkOutPhoto`):**
  - Chụp tự động ngay tại khoảnh khắc bấm nút Check-in/Check-out với độ phân giải nén vừa phải (Base64 JPEG).
  - Lưu trực tiếp vào cột `text` trong bảng `attendances`, phục vụ quản lý đối chiếu trực quan tại Tab "Bảng chấm công" của `TimesheetModal.tsx`.

### 7.3. Kỹ thuật Hiển thị Un-mirror Canvas trên Video Stream Lật gương
- **Vấn đề quang học:** Khi người dùng nhìn vào màn hình Kiosk chấm công, video camera bắt buộc phải lật gương (`transform: scaleX(-1)`) để hành vi chuyển động giống hệt khi soi gương. Tuy nhiên, nếu vẽ trực tiếp khung nhận diện và chữ (ví dụ: "✅ Xác thực chính chủ (65% khớp)") lên canvas cùng lớp biến đổi này, toàn bộ text sẽ bị lật ngược từ phải sang trái.
- **Giải pháp xử lý:**
  1. Giữ nguyên video element với class `-scale-x-100`.
  2. Canvas vẽ overlay được đặt đè lên video với kích thước pixel 1:1.
  3. Để khung viền và chữ bám sát mặt đã lật mà chữ vẫn đọc xuôi chiều:
     - Tọa độ $X$ của khung nhận diện được đảo ngược theo chiều rộng canvas:
       $$x_{\text{draw}} = \text{canvasWidth} - x_{\text{box}} - \text{width}_{\text{box}}$$
     - Nhãn văn bản (Text Label) được vẽ trực tiếp tại tọa độ $x_{\text{draw}}$ trên ngữ cảnh 2D không bị lật gương. Nhờ đó, khung viền di chuyển chuẩn xác theo cử động người dùng và các dòng trạng thái hiển thị rõ ràng, chuyên nghiệp.

### 7.4. Architectural Decision Record (ADR): Gộp Bảng `employees` và `attendances` vào `order_db`
* **Trạng thái:** ĐÃ PHÊ DUYỆT & TRIỂN KHAI.
* **Bối cảnh:** Cần quyết định nơi lưu trữ các thực thể quản lý nhân viên quầy (`Employee`), ca làm việc (`Shift`) và nhật ký chấm công (`Attendance`). Có 3 phương án được cân nhắc:
  1. *Phương án A:* Tách một service mới độc lập (`hr-service` với `hr_db`).
  2. *Phương án B:* Đưa vào `auth-service` / `auth_db`.
  3. *Phương án C (Được chọn):* Tích hợp vào `order-service` / `order_db` (Cơ sở dữ liệu vận hành quầy).
* **Lý do lựa chọn Phương án C:**
  1. **Tính trọn vẹn của Giao dịch Vận hành quầy (ACID Transactions):**
     - Tại quầy thu ngân, phiên ca làm việc (`pos_shift`), ca làm việc chuẩn (`Shift`), thu ngân lập phiếu (`cashierId`) và các hóa đơn bán hàng/phiếu chi tiền mặt có mối quan hệ phụ thuộc lẫn nhau rất chặt chẽ.
     - Khi xuất báo cáo kết ca (`ShiftSummaryModal`), hệ thống cần tính toán đồng bộ giữa giờ vào ca thực tế của thu ngân trong `attendances`, doanh số bán hàng và các phiếu chi phát sinh. Lưu chung trong `order_db` cho phép thực thi truy vấn SQL gộp tốc độ cao mà không cần đến Distributed Transactions (SAGA / 2PC).
  2. **Độ trễ thấp tối đa cho Kiosk Điểm danh quầy (< 50ms):**
     - Trạm Kiosk POS phục vụ cho toàn bộ nhân sự quầy đổi ca dồn dập vào giờ cao điểm. Việc gom chung vào `order-service` giúp giảm thiểu 1 bước RPC mạng phân tán, đảm bảo thao tác chấm công hoàn tất ngay lập tức.
  3. **Phân định ranh giới trách nhiệm (Bounded Context) rõ ràng:**
     - `auth-service` tập trung 100% vào việc xác thực bảo mật tài khoản hệ thống (User credentials, Bcrypt, JWT Token).
     - `order-service` đảm nhiệm toàn bộ thực thể "Vận hành Vật lý tại cửa hàng" (Physical Store Operations: Bàn ăn, Đơn hàng, Ca kíp, Nhân sự quầy, Chấm công, Quỹ tiền mặt).

### 7.5. Cơ Chế Sinh Mã Nhân Viên Tự Động (Auto-increment Employee Code Architecture)
Nhằm ngăn chặn xung đột trùng lặp mã nhân sự do nhập tay và tối ưu hóa trải nghiệm người dùng:
1. **Thuật toán sinh mã tại Backend (`order-service`):**
   - Phương thức `getNextEmployeeCode(branchId?: string)` truy vấn toàn bộ mã nhân viên có tiền tố `NV%` trong bảng `employees`.
   - Trích xuất phần số thứ tự bằng biểu thức chính quy (`regex /^NV(\d+)$/i`), xác định giá trị số lớn nhất hiện tại ($N_{\max}$).
   - Mã tiếp theo được tự động tính: $N_{\text{next}} = N_{\max} + 1$, và format định dạng chuẩn 2 chữ số: `NV${String(N_next).padStart(2, '0')}` (VD: `NV01`, `NV02`, `NV03` -> `NV04`).
2. **Cơ chế RPC & REST Gateway:**
   - Pattern RabbitMQ RPC: `'get_next_employee_code'`.
   - REST API: `GET /employees/next-code` (phân quyền `ADMIN`, `MANAGER`, `CASHIER`).
3. **Cơ chế bảo vệ & hiển thị trên POS UI (`TimesheetModal.tsx`):**
   - Khi mở modal thêm nhân viên, form tự động gọi API lấy mã tiếp theo và điền sẵn vào ô nhập liệu.
   - Ô nhập mã nhân viên được khóa ở chế độ `readOnly` kèm huy hiệu *"Tự động sinh"* và biểu tượng khóa `<Lock />`, ngăn ngừa lỗi người dùng can thiệp.
   - Có cơ chế Fallback tính toán cục bộ trên RAM nếu tạm thời mất mạng. Sau khi tạo nhân viên thành công, mã được tự động refresh cho lượt tiếp theo.

### 7.6. Kiến Trúc Chấm Công Kiosk Độc Lập Hai Cấp (Dual-Access Kiosk Architecture)
Nhằm phục vụ linh hoạt cho toàn bộ nhân sự đổi ca trong ngày mà không phụ thuộc vào trạng thái đăng nhập của thu ngân:
1. **Cấp 1 - Chấm công Công cộng tại Màn hình Đăng nhập (Unauthenticated Login Kiosk):**
   - Đặt nút bấm nổi bật *"⏰ Chấm công Kiosk (Nhận diện khuôn mặt)"* (viền xanh nét đứt `bg-blue-50/80 text-blue-700 border-2 border-dashed border-blue-300`) ngay bên dưới form đăng nhập tại `LoginScreen.tsx`.
   - Nhân viên ca sáng/chiều có thể điểm danh trước khi thu ngân quầy mở máy và đăng nhập tài khoản.
   - API Gateway mở quyền `@Public()` cho `POST /attendances/check-in`, `POST /attendances/check-out` và `GET /employees`, loại bỏ hoàn toàn rào cản mã lỗi `401 Unauthorized`.
   - Luồng vẫn đảm bảo tính an toàn tuyệt đối nhờ cơ chế xác thực kép: **Client-side AI Face Recognition** (so khớp vector 128D) kết hợp **Mã PIN cá nhân 4 số**.
   - Sau khi hoàn tất (hoặc hủy), modal tự động đóng và bảo lưu nguyên vẹn form đăng nhập ban đầu.
2. **Cấp 2 - Chấm công 1-Chạm trên Thanh Header Thu ngân (Authenticated 1-Touch Header Kiosk):**
   - Đưa nút *"⏰ Chấm công Kiosk"* (viền xanh tinh tế, nền gradient `from-blue-50 to-sky-50 text-blue-800 border-blue-300`) trực tiếp ra thanh Top Header tại `Header.tsx` (nằm ở cụm điều khiển bên phải cạnh trạng thái mạng, chuông thông báo và đăng xuất).
   - Cho phép nhân viên đổi ca giữa ngày bấm 1 chạm bật ngay camera điểm danh mà không cần mở menu Drawer.

---

## 8. Kiến Trúc Kiểm Soát Phân Quyền & Xử Lý Ngoại Lệ RBAC RolesGuard

Hệ thống bảo vệ tài nguyên API bằng mô hình Role-Based Access Control (RBAC) chặt chẽ tại tầng API Gateway:

```mermaid
flowchart TD
    REQ["Incoming HTTP Request"] --> JWT_GUARD["JwtAuthGuard (Passport-JWT)"]
    JWT_GUARD --> IS_PUB{"Endpoint có decorator @Public()?"}
    IS_PUB -->|"Có"| PASS_REQ["Bỏ qua xác thực JWT & Cho phép Request"]
    IS_PUB -->|"Không"| VERIFY_TOKEN["Xác thực JWT Token trong Header"]
    VERIFY_TOKEN --> EXTRACT_USER["Trích xuất payload vào request.user"]
    
    EXTRACT_USER --> ROLES_GUARD["RolesGuard (canActivate)"]
    ROLES_GUARD --> CHECK_META{"Endpoint có khai báo @Roles()?"}
    CHECK_META -->|"Không"| ALLOW["Cho phép truy cập"]
    CHECK_META -->|"Có"| CHECK_USER{"request.user & role có tồn tại?"}
    
    CHECK_USER -->|"Không"| ERR_NO_ROLE["throw ForbiddenException('No role found')"]
    CHECK_USER -->|"Có"| MATCH_ROLE{"user.role có nằm trong requiredRoles?"}
    
    MATCH_ROLE -->|"Có"| ALLOW
    MATCH_ROLE -->|"Không"| ERR_FORBIDDEN["throw ForbiddenException('User does not have the required role')"]
```

### Nguyên Lý Thiết Kế Xử Lý Ngoại Lệ (Exception Handling Pattern)
- Trong các phiên bản NestJS tiêu chuẩn, việc trả về `return false` bên trong phương thức `canActivate` có thể khiến framework xử lý theo cơ chế mặc định mà không ném đúng ngoại lệ chuẩn `ForbiddenException` khi chạy trong ngữ cảnh kiểm thử độc lập (Jest Isolation Context).
- Do đó, `RolesGuard` được thiết kế chủ động ném ngoại lệ tường minh:
  ```typescript
  if (!user || !user.role) {
    throw new ForbiddenException('No role found');
  }
  const hasRole = requiredRoles.includes(user.role);
  if (!hasRole) {
    throw new ForbiddenException('User does not have the required role');
  }
  return true;
  ```
- Giải pháp này vừa đảm bảo tính an toàn nghiêm ngặt cho API Gateway trong môi trường thực tế, vừa giúp bộ kiểm thử đơn vị (`roles.guard.spec.ts`) đạt tỷ lệ Pass 100% (10/10 test case).

---

## 9. Hệ Thống Thiết Kế & Chuẩn Hóa Bảng Màu CukCuk POS (Design System)

Nhằm tối ưu hóa công thái học thị giác (visual ergonomics) và giảm thiểu căng thẳng cho nhân viên vận hành trong ca làm việc dài, toàn bộ giao diện `frontend/pos-web` được quy chuẩn đồng nhất theo tông màu **Xanh dương CukCuk & Trắng sáng**:

| Token Màu Sắc | Mã Màu HEX / Tailwind CSS | Mục Đích Sử Dụng trong Giao Diện |
| :--- | :--- | :--- |
| **Primary Brand** | `#0070ba` / `blue-600` (`#2563eb`) | Nút hành động chính (Thanh toán, Xác nhận, Đơn tạm tính Active, Tab Đang chọn). |
| **Primary Dark / Hover** | `blue-700` (`#1d4ed8`) | Trạng thái hover/active của các nút hành động, gradient nền của Header Drawer. |
| **Primary Light / Soft** | `blue-50` (`#eff6ff`) / `sky-50` | Nền các badge trạng thái, thẻ được chọn, viền nhạt `border-blue-200`. |
| **Drawer Header Gradient**| `from-blue-600 via-blue-700 to-sky-600` | Header của Side Menu Drawer (Profile & Session card ca trực). |
| **Neutral Background** | `bg-white` & `bg-zinc-50` / `bg-slate-50` | Nền trang tổng thể, nền thẻ món, nền modal popup. |
| **Neutral Border** | `border-zinc-200` / `border-slate-200` | Đường phân cách danh mục, viền ô nhập liệu, đường chia giỏ hàng. |
| **Text Primary & Muted** | `text-zinc-900` / `text-zinc-500` | Chữ tiêu đề đậm và chữ phụ chú rõ ràng, tương phản cao trên nền trắng. |

---

## 10. Kiến Trúc Gom Traffic Single-Domain & Triển Khai Phân Tán (Single-Domain Proxy & Distributed Deployment)

Nhằm phục vụ mô hình triển khai phân tán (Frontend trên Vercel Edge CDN, Backend & Databases trên VPS hoặc máy phát triển kết nối qua ngrok), hệ thống áp dụng cơ chế Gom Traffic toàn diện:

```mermaid
graph TD
    Client["Client Browser (Vercel SPA: pos-web)"]
    Gateway["API Gateway (Port 3000)<br/>Single Entry Point"]
    OrderSvc["Order Service (Port 3004)"]
    AuthSvc["Auth Service"]
    InvenSvc["Inventory Service"]

    Client -->|"HTTP REST API (GET, POST, PUT, DELETE)"| Gateway
    Client -->|"WebSocket Handshake & Upgrade (/socket.io)"| Gateway

    Gateway -->|"TCP RPC via RabbitMQ"| AuthSvc
    Gateway -->|"TCP RPC via RabbitMQ"| OrderSvc
    Gateway -->|"TCP RPC via RabbitMQ"| InvenSvc

    Gateway -.->|"HTTP Long-Polling & WebSocket Upgrade Proxy (/socket.io)"| OrderSvc
```

### 10.1. Cơ Chế Reverse Proxy WebSocket tại API Gateway
- **Single-Port Architecture:** Thay vì buộc Frontend phải mở 2 kết nối tới 2 domain hoặc 2 port khác nhau (`:3000` cho REST và `:3004` cho Socket), API Gateway tích hợp `http-proxy-middleware` để tiếp nhận toàn bộ request tại đường dẫn `/socket.io`.
- **Hỗ trợ HTTP Upgrade:** Khi client khởi tạo bắt tay nâng cấp lên WebSocket protocol (`Connection: Upgrade`, `Upgrade: websocket`), máy chủ HTTP của Gateway (`server.on('upgrade', ...)`) lập tức ủy thác socket kết nối sang `order-service:3004`.
- **Lợi ích ngrok Free:** Người dùng chỉ cần mở 1 tunnel duy nhất (`ngrok http 3000`), không cần tài khoản trả phí hay mở nhiều domain.
- **Client Auto-Fallback:** Phía Frontend `pos-web` tự động dùng chung `VITE_API_GATEWAY_URL` khi `VITE_SOCKET_URL` không được cấu hình riêng biệt.

### 10.2. Kiến Trúc Kết Nối `product-service` & Fallback Chi Nhánh (`branch-service`)
1. **`product-service` Thực tế (Neon PostgreSQL & Cloudinary):**
   - `ProductController` tại `api-gateway` chuyển tiếp toàn bộ yêu cầu `/categories`, `/toppings`, `/products`, `/products/upload` sang `product-service` qua RabbitMQ RPC (`product_queue`).
   - Hỗ trợ upload file ảnh `multipart/form-data` qua `FileInterceptor('file')` (Multer), bảo toàn nguyên vẹn dữ liệu binary `Buffer` (mã hóa Base64 lossless qua RabbitMQ) để `product-service` đẩy lên Cloudinary (`pos_n70/products`) bằng `streamifier`.
2. **Branch Controller Fallback & Default Branch:** Tuyến đường `@Public() /branches` trả về Chi nhánh 1 mặc định; `JwtAuthGuard` và `AuthService` tự động gán fallback `branchId = "1"` cho người dùng chưa có chi nhánh cụ thể.
3. **CORS Mở Rộng:** Whitelist tự động cho phép `*.vercel.app`, `*.ngrok-free.app`, `*.ngrok.io` cùng danh sách `FRONTEND_URL` tùy chỉnh.

### 10.3. Cơ Chế Tự Động Chốt Ca Điểm Danh (Auto-close Stale Session)
- Khi nhân viên quên hoàn tất tan ca (Check-out) ở ngày hôm trước, `AttendanceService.checkIn()` tự động phát hiện phiên làm việc cũ (>16 giờ hoặc khác ngày), chốt giờ ra mặc định và cho phép nhân viên vào ca mới bình thường của ngày hôm nay.
- Bộ lọc `RpcExceptionFilter` tại API Gateway bắt toàn bộ exception từ microservice qua RabbitMQ, ném về mã lỗi HTTP chuẩn (400, 404) cùng thông báo tiếng Việt chi tiết lên giao diện người dùng.

---

## 11. Cổng Thanh Toán VietQR PayOS & Kiến Trúc Tự Phục Hồi Lỗi Trùng Đơn (PayOS VietQR Napas 247 Integration)

Hệ thống tích hợp cổng thanh toán trực tuyến **PayOS** (chuẩn VietQR Napas 247) cho phép khách hàng quét mã chuyển khoản tức thì từ bất kỳ ứng dụng ngân hàng nào tại Việt Nam (MBBank, Vietcombank, Techcombank, Momo, VNPay...).

```mermaid
graph TD
    Client["Client / POS Web"]
    Gateway["API Gateway (:3000)<br/>@Public() /payments/payos/create"]
    PayOSAPI["PayOS Cloud API<br/>https://api-merchant.payos.vn"]
    VietQR["VietQR Engine<br/>https://img.vietqr.io"]
    Webhook["PayOS Webhook Handler<br/>@Public() /webhooks/payos"]
    OrderSvc["Order Service (:3004)"]

    Client -->|"1. POST /payments/payos/create"| Gateway
    Gateway -->|"2. POST /v2/payment-requests"| PayOSAPI

    PayOSAPI -->|"3a. Thành công (Code 00)"| Gateway
    Gateway -->|"Trả về qrCode, checkoutUrl"| Client

    PayOSAPI -.->|"3b. Lỗi trùng đơn (Code 231) / Ngoại lệ"| Gateway
    Gateway -->|"4. Kích hoạt Self-healing Fallback<br/>(MBBank: 970422 - VQRQAMOXB8388)"| VietQR
    VietQR -->|"Sinh URL ảnh VietQR Napas 247 động"| Gateway
    Gateway -->|"Trả về QR ảnh tự phục hồi + checkoutUrl"| Client

    Client -->|"5. Khách chuyển khoản thành công"| PayOSAPI
    PayOSAPI -->|"6. POST /webhooks/payos (ngrok / domain)"| Webhook
    Webhook -->|"7. RPC update_payment_status"| OrderSvc
    OrderSvc -->|"8. Socket.IO emit 'order:paid'"| Client
```

### 11.1. Chuẩn hóa URL Encoding & Public Access
- Tuyến đường `POST /payments/payos/create` được gắn decorator `@Public()` để cho phép cả thu ngân đã đăng nhập và khách tự phục vụ tại bàn gọi tạo mã mà không bị chặn bởi Stateless JWT Guard.
- Toàn bộ query parameter khi giao tiếp với API PayOS (mô tả thanh toán, tên khách hàng...) được bọc qua hàm `encodeURIComponent`, loại bỏ hoàn toàn lỗi ký tự tiếng Việt có dấu.

### 11.2. Cơ chế Tự Phục Hồi Thông Minh (Self-healing Fallback) khi Bị Trùng Đơn (Error Code 231)
- **Vấn đề:** Khi đơn hàng tại bàn hoặc tại quầy được mở lại mã QR nhiều lần với cùng một `orderCode` (hoặc số ngẫu nhiên trùng khớp), PayOS API từ chối với lỗi `HTTP 400 Bad Request` (`code: "231"`).
- **Giải pháp:** API Gateway bắt ngoại lệ `AxiosError`. Nếu phát hiện mã lỗi `231`:
  1. Hệ thống không ngắt luồng hay ném lỗi về Client.
  2. Tự động lấy cấu hình thụ hưởng chính thức của cửa hàng:
     - Ngân hàng: **MBBank** (BIN: `970422`)
     - Số tài khoản: `VQRQAMOXB8388`
     - Tên chủ tài khoản: `PHAN NHAT QUANG`
  3. Xây dựng trực tiếp chuỗi VietQR Napas 247 chuẩn:
     `https://img.vietqr.io/image/970422-VQRQAMOXB8388-compact2.png?amount=${amount}&addInfo=${encodeURIComponent(description)}&accountName=${encodeURIComponent(accountName)}`
  4. Trả về payload hợp lệ gồm `qrCode` dạng ảnh Napas 247, `checkoutUrl`, và `qrServerFallback`.
  5. Thu ngân và khách hàng vẫn thấy mã QR hiển thị ngay tức khắc trên màn hình, quét mã chuyển khoản thành công 100%.

---

## 12. Đóng Gói Tài Nguyên Tĩnh Nội Bộ & Chiến Lược Render Ảnh F&B Tối Ưu (Static Assets Packaging)

Trong các hệ thống F&B thực tế, việc dựa hoàn toàn vào các URL ảnh trên Internet (Unsplash, Pinterest) tiềm ẩn rủi ro rất lớn: bị chặn bởi chính sách CORS/Hotlinking, lỗi mạng chập chờn hoặc ảnh bị xóa bởi bên thứ ba khiến menu bị vỡ giao diện.

```mermaid
graph LR
    subgraph Browser ["Trình Duyệt Client"]
        IMG["<img src='...' />"]
        Policy["referrerPolicy='no-referrer'"]
        Lazy["loading='lazy'"]
        OnError["onError Handler"]
    end

    subgraph Storage ["Tài Nguyên Nội Bộ"]
        Static["/products/*.jpg (Vercel Edge / Local Public)"]
        Placeholder["SVG / Default Thumbnail Fallback"]
    end

    IMG --> Policy
    Policy --> Lazy
    Lazy -.->|"Tải ảnh thành công"| Static
    Lazy -.->|"Ảnh lỗi / Mất mạng / Bị chặn"| OnError
    OnError -->|"Fallback an toàn"| Placeholder
```

1. **Đóng gói Cục bộ (Local Bundling):** 
   - Thư mục tĩnh `frontend/pos-web/public/products/` lưu trữ trực tiếp các tệp hình ảnh sản phẩm chất lượng cao (ví dụ: `tra-sua-tran-chau.jpg`, `khoai-tay-lac.jpg`).
   - Khi ứng dụng được build và deploy lên Vercel Edge CDN, các tệp này được phục vụ trực tiếp từ cùng domain gốc, tốc độ phản hồi cực nhanh (< 20ms) và hoàn toàn miễn nhiễm với lỗi chặn hotlink bên ngoài.
2. **Chính sách Bảo vệ Hotlink (`referrerPolicy="no-referrer"`):**
   - Mọi thẻ hiển thị hình ảnh món ăn trên POS Web và Customer Web đều được bổ sung thuộc tính `referrerPolicy="no-referrer"`.
   - Thuộc tính này ngăn trình duyệt gửi trường tiêu đề `Referer` sang máy chủ ảnh bên thứ ba, tránh được lỗi HTTP 403 Forbidden hoặc `ERR_BLOCKED_BY_ORB`.
3. **Cơ chế Tự Phục Hồi Hình Ảnh (`onError` Fallback):**
   - Khi có lỗi tải ảnh (URL không tồn tại hoặc mất mạng), sự kiện `onError` lập tức tráo đổi thuộc tính `src` sang ảnh mặc định nội bộ `/products/tra-sua-tran-chau.jpg` hoặc hiển thị biểu tượng Placeholder đồ họa sang trọng, đảm bảo không bao giờ để lại icon ảnh vỡ trên màn hình bán hàng.

---

## 13. Mô Hình Quản Trị Hệ CSDL Phân Tán (Database-per-Service Management & Port Mapping)

Nhằm phục vụ công tác phát triển, kiểm thử và nghiệm thu đồ án KLTN, hệ thống mở cổng kết nối độc lập cho cả 6 cơ sở dữ liệu PostgreSQL thông qua Docker Compose:

| STT | Tên Database | Dịch Vụ Phụ Trách | Container Name | Cổng Host | Tài Khoản / Mật Khẩu | Mục Đích Lưu Trữ |
| :---: | :--- | :--- | :--- | :---: | :---: | :--- |
| **1** | `auth_db` | Auth Service | `fnb_postgres_auth` | `5432` | `postgres` / `password` | Quản lý tài khoản người dùng, phân quyền RBAC (ADMIN, MANAGER, CASHIER, KITCHEN, WAITER), mật khẩu băm Bcrypt. |
| **2** | `product_db` | Product Service | `fnb_postgres_product` | `5434` | `postgres` / `password` | Danh mục món (Trà sữa, Cà phê, Trà trái cây, Đồ ăn vặt), 26 món ăn, kích cỡ Size M/L, 8 loại topping, cấu hình món theo chi nhánh. |
| **3** | `order_db` | Order Service | `fnb_postgres_order` | `5435` | `postgres` / `password` | Vòng đời đơn hàng, chiết khấu, hóa đơn thanh toán, phiếu chi tiền mặt két (`expenses`), phiên ca làm việc (`shifts`), hồ sơ nhân viên (`employees` kèm vector 128D) và dữ liệu chấm công (`attendances`). |
| **4** | `inventory_db`| Inventory Service | `fnb_postgres_inventory` | `5436` | `postgres` / `password` | Danh mục nguyên liệu thô, tồn kho an toàn theo chi nhánh (`branch_stocks`), công thức định mức (`recipes`), lịch sử trừ kho tự động. |
| **5** | `branch_db` | Branch Service | `fnb_postgres_branch` | `5437` | `postgres` / `password` | Danh mục chi nhánh chuỗi, sơ đồ bàn ăn vật lý (`tables`) theo trạng thái trống / đang phục vụ. |
| **6** | `reporting_db`| Reporting Service | `fnb_postgres_reporting` | `5438` | `postgres` / `password` | Dữ liệu tổng hợp báo cáo kinh doanh, sản lượng bán hàng theo ngày/tháng, tỷ lệ hao hụt nguyên liệu. |

### Hướng Dẫn Kết Nối Bằng Công Cụ Trực Quan
- **Chế độ Mặc định Đám mây (Neon Cloud Serverless PostgreSQL - Singapore):** Nhằm tối ưu tài nguyên RAM cho máy phát triển khi chạy đồng thời nhiều container, file `.env` mặc định định tuyến `auth-service`, `product-service`, `order-service` và `inventory-service` sang cụm Neon Cloud (`ep-spring-resonance-ao2usi8g-pooler.c-2.ap-southeast-1.aws.neon.tech`, SSL `sslmode=require`) vẫn đảm bảo tách biệt hoàn toàn 4 database độc lập (`auth_db`, `product_db`, `order_db`, `inventory_db`).
- **VS Code Extension (Khuyến nghị):** Cài đặt extension **Database Client** (cweijan). Bấm biểu tượng Database trên thanh Activity Bar -> Chọn **New Connection (PostgreSQL)** -> Điền Host (`localhost` với cổng `5432..5438` khi bật Postgres Docker, hoặc Host Neon Cloud cổng `5432` kèm bật SSL) -> Bấm Connect để duyệt bảng và xem dữ liệu trực tiếp trong VS Code.
- **DBeaver / DataGrip / Navicat:** Tạo kết nối PostgreSQL mới với thông số tương tự để kiểm tra tính toàn vẹn khóa ngoại, cấu trúc bảng và thực thi các câu lệnh SQL kiểm tra nghiệp vụ.

---

## 14. Kiến Trúc Định Danh Bàn Bằng Mã QR Tĩnh & Cơ Chế Chống Đơn Ảo 3 Lớp (Static Table QR & Anti-Fake Order Architecture)

Trong thực tế vận hành F&B, tem mã QR dán cố định trên mặt bàn (`https://customer-web-lac.vercel.app/?tableId=5`) có ưu điểm bền bỉ, in ấn một lần dùng lâu dài, nhưng lại tiềm ẩn rủi ro nghiệp vụ nghiêm trọng: **khách hàng chụp ảnh mã QR mang về nhà và bấm đặt món ảo**, khiến nhà bếp pha chế lãng phí nguyên vật liệu. Hệ thống giải quyết bài toán này bằng kiến trúc phòng vệ 3 lớp kết hợp kiểm duyệt thời gian thực tại quầy thu ngân:

```mermaid
flowchart TD
    subgraph POS_QR ["1. Tạo & In Tem QR Bàn (pos-web)"]
        TM["TableMap.tsx: Bấm nút [Tạo QR] trên thẻ Bàn 01..20"] --> QRM["TableQrModal.tsx: Render <QRCodeSVG /> (qrcode.react)"]
        QRM --> PRINT_QR["In tem nhiệt 80mm (#table-qr-print) dán cố định tại bàn"]
    end

    subgraph Customer_QR ["2. Khách Quét QR & Lưu Phiên (customer-web)"]
        SCAN["Điện thoại quét QR (?tableId=5)"] --> HOOK["useTableSession.ts: Lưu sessionStorage (customer_table_id='5')"]
        HOOK --> ORDER_REQ["POST /orders (source: 'QR', tableId: '5', header: ngrok-skip-browser-warning)"]
    end

    subgraph Defense_Layers ["3. Phòng Vệ 3 Lớp & Duyệt Đơn Tại Quầy (order-service & pos-web)"]
        ORDER_REQ --> L1{"Lớp 1: Có ca làm việc đang mở (Shift.isActive) & Bàn <= 3 đơn chờ?"}
        L1 -->|"Không đạt"| BLOCK["400 Bad Request: Quán chưa mở ca hoặc quá giới hạn chờ duyệt"]
        L1 -->|"Hợp lệ"| L2["Lớp 2: Lưu Order với status = WAITING_CONFIRM<br/>(KHÔNG bắn lệnh xuống bếp KDS)"]
        L2 --> EMIT_PENDING["Socket.IO emit 'QR_ORDER_PENDING' tới POS Room"]
        EMIT_PENDING --> CASHIER_CHECK{"Lớp 3: Thu ngân kiểm tra bàn thực tế<br/>(QrOrderApprovalModal.tsx)"}
        CASHIER_CHECK -->|"Có khách thật -> Xác nhận"| CONFIRM["POST /orders/:id/confirm-qr<br/>status: WAITING_CONFIRM -> PENDING"]
        CASHIER_CHECK -->|"Bàn trống -> Từ chối"| REJECT["POST /orders/:id/reject-qr<br/>status: WAITING_CONFIRM -> CANCELLED"]
        CONFIRM --> KDS_NOTIFY["Emit 'NEW_ORDER_CREATED' tới KDS Bếp<br/>& 'QR_ORDER_UPDATED' tới Điện thoại khách"]
        REJECT --> CW_REJECT["Emit 'QR_ORDER_UPDATED' (REJECTED) tới Điện thoại khách"]
    end
```

### Các Thành Phần Cốt Lõi
1. **Sinh & In Tem QR Vector trên POS (`TableQrModal.tsx`):**
   - Mỗi bàn trên sơ đồ `TableMap.tsx` tích hợp nút **"Tạo QR"**, sử dụng thư viện `qrcode.react` tạo mã SVG sắc nét ở mọi kích thước in kèm tiêu đề tên bàn (`BÀN B05`), URL công khai và nút **"In tem QR (80mm)"** qua React Portal `#print-root`.
2. **Quản lý Phiên Bàn bằng `sessionStorage` (`useTableSession.ts`):**
   - Bắt linh hoạt tham số từ cả Query (`/?tableId=5`, `/?table=B05`) và Path (`/table/5`), chuẩn hóa về ID số và lưu trong `sessionStorage` giúp khách hàng F5 tải lại trang hoặc lọc danh mục món không bị mất số bàn, đồng thời tự hủy phiên khi đóng trình duyệt.
3. **Bảo vệ Nguyên liệu Nhà Bếp Tuyệt đối (`WAITING_CONFIRM`):**
   - Màn hình bếp KDS chỉ nhận lệnh chế biến (`NEW_ORDER_CREATED`) sau khi thu ngân bấm xác nhận tại quầy. Khi thanh toán đóng bàn (`processTablePayment`), hệ thống chỉ cộng tiền các đơn đã được xác nhận (`PENDING` / `IN_PROGRESS`) và tự động hủy sạch các đơn `WAITING_CONFIRM` chưa duyệt còn sót lại.

---

## 15. Kiến Trúc `product-service` Kết Nối Neon PostgreSQL & Tích Hợp Cloudinary CDN (`pos_n70/products`)

Nhằm quản lý thực đơn tập trung, đồng bộ hình ảnh sản phẩm tốc độ cao và cho phép nhân viên/quản lý thêm sửa món ăn trực tiếp trên POS Web, hệ thống triển khai microservice `product-service` kết hợp dịch vụ lưu trữ đám mây **Cloudinary**:

```mermaid
flowchart LR
    subgraph Frontend ["Frontend (pos-web & customer-web)"]
        POS_UI["ProductFormModal.tsx<br/>Chọn ảnh từ máy tính / Nhập URL"]
        MENU_UI["ProductList.tsx & customer-web<br/>Hiển thị Menu từ API"]
    end

    subgraph Gateway ["API Gateway (:3000)"]
        MULTER["FileInterceptor('file')<br/>Đọc Buffer -> Base64 lossless"]
    end

    subgraph ProductSvc ["product-service (:3002)"]
        CTRL["ProductController & Service<br/>Auto-Seed 4 Categories, 8 Toppings, 26 Products"]
        CLOUD_SVC["CloudinaryService<br/>streamifier -> upload_stream"]
    end

    subgraph CloudInfra ["Hạ Tầng Đám Mây"]
        CLOUDINARY[("Cloudinary CDN<br/>Folder: pos_n70/products")]
        NEON_DB[("Neon PostgreSQL<br/>product_db")]
    end

    POS_UI -->|"POST /products/upload (multipart/form-data)"| MULTER
    MULTER -->|"RabbitMQ RPC (product_queue)"| CTRL
    CTRL --> CLOUD_SVC
    CLOUD_SVC -->|"Upload Buffer / Seed Image"| CLOUDINARY
    CLOUDINARY -->|"Trả về secure_url"| CLOUD_SVC
    CTRL -->|"Lưu Category, Topping, Product (imageUrl)"| NEON_DB
    MENU_UI -->|"GET /categories, /products, /toppings"| MULTER
```

### Các Điểm Nhấn Kỹ Thuật
1. **Chuyển tiếp File Binary Không Suy Hao (Lossless Multipart Forwarding):**
   - `api-gateway` sử dụng `FileInterceptor('file')` của Multer để đọc trực tiếp luồng `multipart/form-data` thành `Buffer`, mã hóa sang chuỗi Base64 và gửi qua RabbitMQ RPC (`upload_product_image`, `create_product`, `update_product`).
   - Tại `product-service`, `Buffer.from(fileBase64, 'base64')` khôi phục chính xác 100% dữ liệu nhị phân của ảnh và truyền qua `streamifier.createReadStream(buffer).pipe(cloudinary.uploader.upload_stream({ folder: 'pos_n70/products' }))`.
2. **Cơ chế Auto-Seed & Tự động Migrate Ảnh sang Cloudinary:**
   - Khi khởi chạy `product-service` (`onModuleInit`) hoặc thực thi `node scripts/sync-and-seed-neon.js`, nếu phát hiện món ăn đang dùng đường dẫn ảnh nội bộ (`/products/...`) hoặc link ngoài và 3 biến môi trường `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` đã được cấu hình, hệ thống tự động đẩy ảnh lên folder `pos_n70/products` của Cloudinary và lưu `secure_url` vào bảng `products` trên `product_db` (giữ nguyên nếu đã là link `res.cloudinary.com`).

---

## 16. Kiến Trúc Chuỗi Đa Chi Nhánh (`branch-service` & Multi-Branch Isolation)

Hệ thống hỗ trợ quản lý vận hành đồng thời nhiều chi nhánh thông qua microservice `branch-service` (HTTP Port `3003` + RabbitMQ `branch_queue`, kết nối Neon `branch_db`) và cơ chế cô lập dữ liệu theo `branchId` xuyên suốt toàn hệ sinh thái:

```mermaid
flowchart TD
    subgraph ClientLayer ["Giao diện Đa Chi nhánh"]
        POS_SW["POS Web: Branch Switcher (ALL / CN01 / CN02 / CN03)<br/>& Màn hình BranchManagement.tsx"]
        KDS_SW["KDS Web: Bộ chọn Chi nhánh Bếp"]
        CW_QR["Customer Web: Quét QR (?branchId=X&tableId=Y)"]
    end

    subgraph GatewayLayer ["API Gateway (:3000)"]
        GW_BR["BranchController (/branches, /branches/:id/tables)"]
        GW_ORD["OrderController (POST /orders)<br/>Validate branchId != ALL/empty + gắn createdBy từ JWT"]
    end

    subgraph ServicesLayer ["Microservices Cô lập Dữ liệu theo branchId"]
        BR_SVC["branch-service (:3003)<br/>Auto-Seed 2 CN + 16 bàn<br/>Lưu cấu hình Wi-Fi in Bill"]
        ORD_SVC["order-service (:3004)<br/>Socket.IO Room: branch_${branchId}<br/>Tự rời room cũ khi đổi chi nhánh"]
        INV_SVC["inventory-service<br/>Tồn kho độc lập từng branchId"]
    end

    subgraph DBs ["Neon Cloud PostgreSQL"]
        BR_DB[("branch_db<br/>branches, branch_tables")]
        ORD_DB[("order_db<br/>orders.branchId, orders.createdBy")]
        INV_DB[("inventory_db<br/>stocks(branchId, ingredientId)")]
    end

    POS_SW --> GW_BR
    CW_QR --> GW_BR
    POS_SW -->|"Chọn chi nhánh cụ thể mới cho tạo đơn"| GW_ORD
    GW_BR -->|"RabbitMQ ({ cmd: 'get_branches' })"| BR_SVC
    GW_ORD -->|"RabbitMQ ('create_order')"| ORD_SVC
    BR_SVC --> BR_DB
    ORD_SVC --> ORD_DB
    INV_SVC --> INV_DB
    ORD_SVC -.->|"Socket.IO Room Isolation"| POS_SW
    ORD_SVC -.->|"Socket.IO Room Isolation"| KDS_SW
    ORD_SVC -.->|"Socket.IO Room Isolation"| CW_QR
```

### Các Nguyên Tắc Cô Lập & Ràng Buộc Quan Trọng
1. **Ràng buộc Tạo đơn Đa Chi nhánh (Admin Guard):** Khi tài khoản `ADMIN` chọn chế độ *"Tất cả chi nhánh"* (`branchId = "ALL"`) trên `pos-web`, màn hình bán hàng (`OrderPanel.tsx`) tự động vô hiệu hóa nút *Lưu tạm*, *Gửi bếp*, *Thanh toán*, *Chọn bàn* và hiển thị cảnh báo. Ở tầng Backend (`api-gateway` & `order-service`), `POST /orders` kiểm tra bắt buộc `branchId` hợp lệ (trả về `HTTP 400` nếu rỗng/`ALL`) và tự động lưu `createdBy` (`<username> (<ROLE>)` hoặc `CUSTOMER_QR`).
2. **Cô lập Realtime Socket.IO (`EventsGateway`):** Mọi kết nối từ POS, KDS và Customer Web đều được chuẩn hóa vào room `branch_${branchId}` và tự động rời room cũ khi chuyển chi nhánh, ngăn chặn hoàn toàn rò rỉ thông báo bếp/thu ngân chéo chi nhánh.
3. **Đồng bộ Thông tin Chi nhánh:** Địa chỉ, hotline, tên & mật khẩu Wi-Fi cấu hình trong `branch-service` được tự động in lên hóa đơn (`Receipt.tsx`), gắn vào URL mã QR (`TableQrModal.tsx`) và đồng bộ vào danh sách chọn chi nhánh của *Quản lý Nhân sự & Bảng công* (`TimesheetModal.tsx`).

---

## 17. Kiến Trúc `reporting-service` & Trợ Lý AI Google Gemini (`@google/genai`)

Phân hệ báo cáo & phân tích thông minh hoạt động theo mô hình **Context-Grounded AI Analytics** (AI chỉ phân tích trên số liệu thật tổng hợp qua RabbitMQ RPC, không tự bịa số liệu), kết hợp cơ chế **Cache theo chữ ký dữ liệu** và **Dự phòng 2 tầng**:

```mermaid
sequenceDiagram
    autonumber
    actor Owner as Chủ quán / Admin (POS Web)
    participant GW as API Gateway (:3000)
    participant RS as reporting-service (:3005)
    participant RPC as order / inventory / branch services
    participant RDB as Neon reporting_db
    participant GEM as Google Gemini API (@google/genai)

    Owner->>GW: POST /reports/ai-summary { branchId, startDate, endDate }
    GW->>RS: RabbitMQ RPC ('report_ai_summary')
    RS->>RPC: Gọi song song get_orders, get_recipes, get_ingredients, { cmd: 'get_branches' }
    RPC-->>RS: Dữ liệu thực tế (Doanh thu, BOM COGS, Top món, Giờ cao điểm, Chi nhánh)
    RS->>RDB: Kiểm tra ai_report_cache theo cacheKey<br/>(branchId_start_end_b{N}_o{orders}_r{rev}_v{voids})
    alt Có Cache hợp lệ (< 6 giờ) & không forceRefresh
        RDB-->>RS: Trả JSON phân tích đã lưu (0ms tốn quota)
    else Dữ liệu mới hoặc forceRefresh = true
        RS->>GEM: generateContent (JSON Schema)<br/>Fallback chain: gemini-3.5-flash-lite -> 3.1-flash-lite -> 3.8-flash
        alt Gemini trả lời thành công
            GEM-->>RS: JSON { overview, highlights[], warnings[], actionableTips[] }
            RS->>RDB: Lưu/cập nhật vào ai_report_cache
        else Lỗi mạng / Hết quota / Chưa cấu hình Key
            RS->>RS: Chạy bộ phân tích cục bộ (Rule-based Fallback) - Không lưu cache lỗi
        end
    end
    RS-->>GW: Kết quả phân tích có cấu trúc
    GW-->>Owner: Hiển thị thẻ Điểm sáng, Cảnh báo, 3 Gợi ý & AI Copilot Drawer
```

### Các Điểm Nhấn Kỹ Thuật
1. **Tổng hợp Đa Service Chuẩn Database-per-Service:** `reporting-service` không truy cập chéo DB của service khác mà tổng hợp dữ liệu theo thời gian thực qua RabbitMQ RPC (chuẩn hóa múi giờ Việt Nam `UTC+7`) và lưu lịch sử snapshot vào `report_snapshots`.
2. **Cache Thông minh theo Chữ ký Dữ liệu (`ai_report_cache`):** Khóa cache gắn kèm số lượng chi nhánh, tổng số đơn, doanh thu và số đơn hủy; vừa tiết kiệm tối đa quota Google Gemini khi xem lặp lại, vừa tự động làm mới ngay lập tức khi có đơn hàng hoặc chi nhánh mới.
3. **Độ sẵn sàng cao (High Availability):** Tự động xoay vòng 3 model (`gemini-3.5-flash-lite` → `gemini-3.1-flash-lite` → `gemini-3.8-flash`) khi gặp lỗi quá tải tạm thời (503/429), kèm bộ phân tích cục bộ dự phòng và cấu hình timeout riêng `60s` trên `AiReportAssistant.tsx`.







---

## Cập nhật Kiến trúc & Dữ liệu Hiện tại

### 1. Thực thể & Bảng dữ liệu bổ sung
- **`product_db.branch_product_availabilities` (`BranchProductAvailability`):** Lưu `isAvailable` và `customPrice` (sử dụng `nullableNumericTransformer` để bảo toàn `null`) theo khóa duy nhất `(branchId, productId)`.
- **`order_db.vouchers` (`Voucher`):** Lưu cấu hình mã khuyến mãi (`code`, `discountType`, `discountValue`, `maxDiscountAmount` dùng `nullableNumericTransformer`, `minOrderAmount`, `maxUses`, `usedCount`, `expiresAt`, `branchId`, `isActive`). Thực thể `Order` bổ sung cột `voucherCode` để ghi vết và hoàn lượt dùng khi hủy/void đơn.
- **`inventory_db.recipe` (Mở rộng cho Topping BOM):** Tái sử dụng bảng `recipe` và `recipe_item` với quy ước `productId = "TOPPING:<toppingId>"` và `size = "DEFAULT"`. Khi nhận `order.deduct_stock` có `items[].toppings`, `inventory-service` trừ kho đồng thời cho món chính và topping trong cùng TypeORM Transaction, ghi log `ORDER_DEDUCT` để cơ chế hoàn kho (`ORDER_RESTORE`) và AI Dự báo nhập kho tự động bao phủ cả topping.

### 2. Quy chuẩn Luồng Vận hành POS & KDS
- **Tách luồng Pre-pay / Post-pay:** Đơn `TAKE_AWAY` chỉ thanh toán trước (ẩn nút `Gửi bếp`). Đơn `AT_TABLE` gửi bếp nhiều đợt, hỗ trợ nút `+ Gọi thêm món` trực tiếp từ Sơ đồ bàn (`TableMap.tsx`) và ẩn nút `Thanh toán` khi đang gọi thêm để tránh tách hóa đơn / sót tiền đợt cũ.
- **Sửa đơn & Bảo vệ tiến độ bếp:** Modal Sửa đơn (`OrderManagement.tsx`) khóa chỉ đọc `Hình thức phục vụ`, gỡ bỏ thêm món không đủ Size/Topping, tập trung vào chuyển bàn, chỉnh số lượng, xóa món và sửa ghi chú; hiển thị cảnh báo nếu có món đã `IN_PROGRESS`/`COMPLETED`.
- **Khôi phục trạng thái KDS:** `kds-web/src/hooks/useSocket.ts` tự động gọi `GET /orders/active?branchId=` khi mở trang, chuyển chi nhánh hoặc kết nối lại Socket.IO.
- **Trải nghiệm thực đơn:** Cả `pos-web` và `customer-web` đều có tab danh mục **`Tất cả`** làm mặc định ở tầng UI (không tạo danh mục giả trong DB).

### 3. Dữ liệu vận hành chuẩn hóa trên Neon Cloud PostgreSQL
- **Chi nhánh:** 3 chi nhánh (*Chi nhánh 1 - Quận 1*, *Chi nhánh 2 - Bình Thạnh*, *Chi nhánh 3 - Gò Vấp*).
- **Thực đơn:** 7 danh mục (`C1`–`C7`), 67 món ăn/đồ uống đang hoạt động, 11 topping (`T1`–`T11`).
- **Kho & BOM:** 28 nguyên liệu sát thực tế quán café – bánh ngọt, đồng bộ tồn kho cho cả 3 chi nhánh (`28/28` mỗi chi nhánh), 201 công thức BOM cho 67 món chính (3 size S/M/L) và 11 công thức BOM cho 11 topping.

### 4. Kết quả đo hiệu năng thực tế (Docker Compose + Neon Cloud)
- HTTP `POST /orders` qua API Gateway (50 mẫu): trung bình **209,7 ms** (Min `135,5 ms`, P95 `476,2 ms`).
- Socket.IO `POS → Order Service → KDS` (50 mẫu): trung bình **206,1 ms** (Min `134,1 ms`, P95 `472,5 ms`).
- RabbitMQ `order.deduct_stock` (`Order → Inventory → Neon DB`): trung bình **~405 ms** (`399–412 ms`).
