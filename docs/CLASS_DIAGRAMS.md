# Sơ đồ Lớp Hệ thống (Class Diagrams)

Tài liệu này cung cấp các sơ đồ lớp (Class Diagrams) chuẩn UML cho toàn bộ hệ thống Microservices Quản lý Bán hàng F&B. Các sơ đồ này thể hiện chi tiết cấu trúc thực thể TypeORM, thuộc tính, kiểu dữ liệu, các quan hệ (1-n, 1-1, n-n) và bảng từ điển dữ liệu phục vụ Báo cáo Khóa luận Tốt nghiệp.

---

## 1. Sơ đồ Miền Tổng thể Hệ thống (Domain Model Overview)

Sơ đồ thể hiện bức tranh tổng quan về các thực thể cốt lõi và mối quan hệ nghiệp vụ giữa chúng xuyên suốt các Microservices (các tham chiếu chéo service được lưu dưới dạng Foreign Key mềm qua chuỗi UUID/ID).

```mermaid
classDiagram
    direction TB
    
    %% Core Entities
    class User
    class Branch
    class BranchTable
    class Product
    class Order
    class Ingredient
    class Employee
    class Shift
    class Attendance
    class ReportSnapshot
    class AiReportCache
    
    %% Relationships
    Branch "1" *-- "*" BranchTable : has tables
    Branch "1" -- "*" User : has accounts
    Branch "1" -- "*" Employee : employs
    Branch "1" -- "*" Shift : defines
    Branch "1" -- "*" Order : receives
    Branch "1" -- "*" Product : sells
    Branch "1" -- "*" Ingredient : stocks
    Branch "1" -- "*" ReportSnapshot : summarized in
    
    Order "*" -- "*" Product : contains
    Product "1" -- "*" Ingredient : made of (Recipe)
    User "1" -- "*" Order : creates (Cashier/Admin)
    Employee "1" -- "*" Attendance : logs
    Shift "1" -- "*" Attendance : scheduled in
    ReportSnapshot .. AiReportCache : analyzed by Gemini AI
```

---

## 2. Sơ đồ Chi tiết theo Từng Phân hệ Microservice

### 2.1. Phân hệ Xác thực & Phân quyền (Auth Service)

Quản lý hồ sơ nhân viên, mật khẩu đã mã hóa và quyền hạn theo mô hình RBAC.

```mermaid
classDiagram
    direction LR

    class User {
        +UUID id PK
        +String username
        +String password
        +String fullName
        +Role role
        +UUID branchId FK
        +Boolean isActive
        +Date createdAt
        +Date updatedAt
    }

    class Role {
        <<enumeration>>
        ADMIN
        MANAGER
        CASHIER
        KITCHEN
        WAITER
    }

    User "*" --> "1" Role : has
```

---

### 2.2. Phân hệ Bán hàng & Đơn hàng (Order Service)

Quản lý toàn bộ vòng đời đơn hàng, các món ăn kèm tuỳ chọn kích cỡ (Size), Topping, chiết khấu và giao dịch thanh toán.

```mermaid
classDiagram
    direction TB

    class Order {
        +UUID id PK
        +BigInt orderCode
        +String branchId FK
        +String cashierId FK
        +String createdBy
        +String tableId
        +OrderType orderType
        +OrderStatus status
        +Float totalAmount
        +Float finalAmount
        +Integer discountPercent
        +String paymentMethod
        +String cancelReason
        +String cancelledBy
        +Date cancelledAt
        +Date createdAt
        +Date updatedAt
    }

    class Expense {
        +UUID id PK
        +String branchId
        +String cashierId
        +Float amount
        +String reason
        +String note
        +Date createdAt
    }

    class Shift {
        +UUID id PK
        +String branchId
        +String code
        +String name
        +String startTime
        +String endTime
        +Integer gracePeriodMinutes
        +Boolean isActive
        +Date createdAt
        +Date updatedAt
    }

    class Employee {
        +UUID id PK
        +String branchId
        +String employeeCode
        +String fullName
        +String role
        +String pinCode
        +String avatarUrl
        +FloatArray128 faceDescriptor
        +Boolean isActive
        +Date createdAt
        +Date updatedAt
    }

    class Attendance {
        +UUID id PK
        +UUID employeeId FK
        +String branchId
        +String shiftId FK
        +String shiftCode
        +Date checkInAt
        +String checkInPhoto (nullable)
        +Date checkOutAt (nullable)
        +String checkOutPhoto (nullable)
        +Float workingHours (nullable)
        +String status
        +Boolean isFaceVerified
        +Date createdAt
    }

    class OrderItem {
        +UUID id PK
        +UUID orderId FK
        +UUID productId FK
        +String productName
        +Integer quantity
        +Float unitPrice
        +String size
        +String note
        +OrderItemStatus itemStatus
    }

    class OrderItemTopping {
        +UUID id PK
        +UUID orderItemId FK
        +UUID toppingId FK
        +String toppingName
        +Integer quantity
        +Float price
    }

    class Payment {
        +UUID id PK
        +UUID orderId FK
        +Float amount
        +PaymentMethod paymentMethod
        +Date paidAt
    }

    class OrderStatus {
        <<enumeration>>
        WAITING_CONFIRM
        PENDING
        CONFIRMED
        PREPARING
        IN_PROGRESS
        COMPLETED
        PAID
        CANCELLED
        VOIDED
    }

    class OrderItemStatus {
        <<enumeration>>
        PENDING
        IN_PROGRESS
        COMPLETED
    }

    class OrderType {
        <<enumeration>>
        AT_TABLE
        TAKE_AWAY
        DELIVERY
    }
    
    class PaymentMethod {
        <<enumeration>>
        CASH
        BANK_TRANSFER
        E_WALLET
    }

    Order "1" *-- "*" OrderItem : contains
    OrderItem "1" *-- "*" OrderItemTopping : has
    Order "1" *-- "0..1" Payment : settled by
    Order "*" --> "1" OrderStatus : is in
    Order "*" --> "1" OrderType : is of type
    OrderItem "*" --> "1" OrderItemStatus : has status
    Payment "*" --> "1" PaymentMethod : uses
    Employee "1" -- "*" Attendance : logs
    Shift "1" -- "*" Attendance : scheduled in
```

> [!NOTE]
> **Chuẩn hóa Kiểu Dữ liệu Số (`columnNumericTransformer`):**
> Các cột lưu trữ số tiền (như `totalAmount`, `finalAmount` trong `Order`, `unitPrice` trong `OrderItem`, `price` trong `OrderItemTopping`, `amount` trong `Payment`, và `amount` trong `Expense`) được cấu hình TypeORM `decimal` kèm bộ chuyển đổi `columnNumericTransformer`. Bộ chuyển đổi này tự động parse chuỗi số thập phân từ PostgreSQL thành kiểu số thực JavaScript `number`, ngăn chặn lỗi hiển thị chuỗi dư `.00` (ví dụ: `"40000.00"` -> `40000`) khi truyền về Client.

---

### 2.3. Phân hệ Quản lý Kho & Định mức Công thức (Inventory Service)

Quản lý danh mục nguyên vật liệu thô, định mức tồn kho chi nhánh, công thức cấu thành sản phẩm và biến động xuất nhập tồn.

```mermaid
classDiagram
    direction TB

    class Ingredient {
        +UUID id PK
        +String name
        +String unit
        +Date createdAt
        +Date updatedAt
    }

    class BranchStock {
        +UUID id PK
        +UUID branchId FK
        +UUID ingredientId FK
        +Float quantity
        +Float minThreshold
    }

    class Recipe {
        +UUID id PK
        +UUID productId FK
        +String size
        +String description
        +Date createdAt
    }

    class RecipeItem {
        +UUID id PK
        +UUID recipeId FK
        +UUID ingredientId FK
        +Float requiredQuantity
    }

    class StockTransaction {
        +UUID id PK
        +UUID branchId FK
        +UUID ingredientId FK
        +TransactionType type
        +Float quantityChange
        +Float balanceAfter
        +String referenceId
        +String note
        +Date createdAt
    }

    class TransactionType {
        <<enumeration>>
        STOCK_IN
        STOCK_OUT
        SALES_DEDUCTION
        WASTE
    }

    Ingredient "1" -- "*" BranchStock : tracked in
    Recipe "1" *-- "*" RecipeItem : requires
    Ingredient "1" -- "*" RecipeItem : used as
    Ingredient "1" -- "*" StockTransaction : log history
    StockTransaction "*" --> "1" TransactionType : classified as
```

---

### 2.4. Phân hệ Sản phẩm & Sơ đồ Bàn (Product & Branch Services)

Quản lý danh mục thực đơn, tuỳ biến kích cỡ, Topping, tính khả dụng theo từng chi nhánh và sơ đồ bàn ăn phục vụ khách tại quán.

```mermaid
classDiagram
    direction TB

    class Category {
        +UUID id PK
        +String name
        +String description
        +Integer displayOrder
    }

    class Product {
        +UUID id PK
        +UUID categoryId FK
        +String name
        +String description
        +Float basePrice
        +String imageUrl
        +Boolean isActive
    }

    class ProductSize {
        +UUID id PK
        +UUID productId FK
        +String sizeName
        +Float priceModifier
    }

    class Topping {
        +UUID id PK
        +String name
        +Float price
        +Boolean isActive
    }

    class BranchProductAvailability {
        +UUID id PK
        +UUID branchId FK
        +UUID productId FK
        +Boolean isAvailable
    }

    class Branch {
        +String id PK
        +String code
        +String name
        +String address
        +String phone
        +String openTime
        +String closeTime
        +String wifiName
        +String wifiPassword
        +Boolean isActive
        +Date createdAt
        +Date updatedAt
    }

    class BranchTable {
        +UUID id PK
        +String branchId FK
        +String tableNumber
        +String name
        +String area
        +Integer capacity
        +TableStatus status
        +Date createdAt
        +Date updatedAt
    }

    class TableStatus {
        <<enumeration>>
        AVAILABLE
        OCCUPIED
    }

    Category "1" -- "*" Product : groups
    Product "1" *-- "*" ProductSize : offers
    Product "*" -- "*" Topping : allows
    Product "1" -- "*" BranchProductAvailability : sold at
    Branch "1" -- "*" BranchProductAvailability : configures menu
    Branch "1" *-- "*" BranchTable : has
    BranchTable "*" --> "1" TableStatus : is in
```

---

### 2.5. Phân hệ Báo cáo Thống kê & Trợ lý AI Google Gemini (Reporting Service)

Quản lý snapshot báo cáo doanh thu/lợi nhuận gộp và cache phân tích thông minh từ Google Gemini API trên cơ sở dữ liệu `reporting_db`:

```mermaid
classDiagram
    direction LR

    class ReportSnapshot {
        +UUID id PK
        +String branchId
        +String startDate
        +String endDate
        +Decimal netRevenue
        +Decimal estimatedCogs
        +Decimal grossProfit
        +Integer totalOrders
        +Integer voidedCount
        +Decimal voidedAmount
        +Date createdAt
    }

    class AiReportCache {
        +UUID id PK
        +String cacheKey UK
        +Text summaryContent
        +Date createdAt
        +Date updatedAt
    }

    class ReportingService {
        +getOverview(query)
        +getRevenueChart(query)
        +getPaymentMethods(query)
        +getTopProducts(query)
        +getPeakHours(query)
        +getBranchesComparison(query)
        +getExportOrders(query)
    }

    class AiAnalyticsService {
        +generateAiSummary(req)
        +chatWithAi(req)
        -generateWithFallback(client, models, prompt)
        -buildFallbackSummary(context)
    }

    ReportingService --> ReportSnapshot : persists
    AiAnalyticsService --> ReportingService : aggregates context via
    AiAnalyticsService --> AiReportCache : caches JSON in
```

---

### 2.6. Phân hệ Giao diện Thu ngân & Hóa đơn Tạm tính (POS Web Client-Side State)

Mô hình cấu trúc dữ liệu lưu trữ cục bộ tại trình duyệt máy POS (`localStorage.pos_held_orders`), phục vụ tính năng lưu tạm hóa đơn khi hàng đợi đông:

```mermaid
classDiagram
    direction TB

    class HeldOrder {
        +String id PK
        +String code
        +String createdAt
        +OrderType orderType
        +String tableId
        +CartItem[] items
        +Float subtotal
        +DiscountType discountType
        +String discountInput
        +Float discountAmount
        +Float finalTotal
        +String note
    }

    class CartItem {
        +String productId
        +String productName
        +String size
        +Float unitPrice
        +Integer quantity
        +String note
        +CartItemTopping[] toppings
    }

    class CartItemTopping {
        +String toppingId
        +String toppingName
        +Float price
        +Integer quantity
    }

    class DiscountType {
        <<enumeration>>
        PERCENT
        AMOUNT
    }

    HeldOrder "1" *-- "*" CartItem : stores snapshot
    CartItem "1" *-- "*" CartItemTopping : includes
    HeldOrder --> DiscountType : calculates via
```

---

## 3. Từ điển Dữ liệu & Ý nghĩa Thực thể (Data Dictionary)

| Phân hệ | Thực thể (Class) | Ý nghĩa / Vai trò trong Hệ thống |
| :--- | :--- | :--- |
| **Auth** | `User` | Tài khoản nhân sự đăng nhập vào hệ thống POS / KDS. Thuộc về một chi nhánh và có một vai trò cụ thể. |
| **Auth** | `Role` | Enum định nghĩa vai trò RBAC: `ADMIN` (Quản trị viên), `MANAGER` (Quản lý chi nhánh), `CASHIER` (Thu ngân), `KITCHEN` (Đầu bếp), `WAITER` (Nhân viên phục vụ bàn). |
| **Order** | `Order` | Thực thể đơn hàng cốt lõi. Chứa tổng tiền (`totalAmount`, `finalAmount`), chiết khấu (`discountPercent`), bàn số (`tableId`), người tạo đơn (`createdBy` — phân biệt Admin/Thu ngân/QR), phương thức thanh toán (`paymentMethod`), thông tin hủy/void (`cancelReason`, `cancelledBy`, `cancelledAt`) và trạng thái vòng đời (`WAITING_CONFIRM`, `PENDING`, `CONFIRMED`, `PREPARING`, `IN_PROGRESS`, `COMPLETED`, `PAID`, `CANCELLED`, `VOIDED`). |
| **Order** | `OrderItem` | Chi tiết món ăn trong đơn, kích cỡ (Size), số lượng, đơn giá và ghi chú riêng của khách hàng. Có trạng thái chế biến riêng (`itemStatus`). |
| **Order** | `OrderItemTopping` | Các món thêm (trân châu, thạch, phô mai...) gắn kèm với một món ăn cụ thể trong đơn. |
| **Order** | `Payment` | Giao dịch tài chính gắn với đơn hàng. Lưu trữ phương thức thanh toán (`CASH`, `BANK_TRANSFER`), số tiền khách trả và thời điểm hoàn tất. |
| **Order** | `Expense` | Phiếu chi tiền mặt phát sinh tại két thu ngân trong ca (mua đá cây, nguyên vật liệu tươi đột xuất, vật phẩm sửa chữa nhỏ). Chứa `amount`, `reason`, `note`, `cashierId`, `branchId` và thời điểm chi `createdAt`. |
| **Order** | `Shift` | Cấu hình khung giờ ca làm việc chuẩn tại hệ thống/chi nhánh (`code`, `name`, `startTime`, `endTime`, `gracePeriodMinutes`, `isActive`). Cung cấp dữ liệu ca động cho thu ngân mở ca và đối soát báo cáo kết ca. |
| **Order** | `Employee` | Hồ sơ nhân viên phục vụ tại quầy/chi nhánh (`employeeCode` chuẩn hóa `NVxx` tự động sinh tăng dần, `fullName`, `role`, `pinCode`, `faceDescriptor`, `avatarUrl`, `isActive`). Phục vụ nhận diện khuôn mặt sinh trắc học và chấm công Kiosk. |
| **Order** | `Attendance` | Bản ghi chấm công vào/tan ca của nhân sự (`checkInAt`, `checkInPhoto`, `checkOutAt`, `checkOutPhoto`, `workingHours`, `status`, `isFaceVerified`). Gắn liền với ca chuẩn (`Shift`) và nhân viên (`Employee`). |
| **POS Web (Client)** | `HeldOrder` | Đối tượng hóa đơn lưu tạm cục bộ tại trình duyệt máy POS (`localStorage.pos_held_orders`). Lưu snapshot trọn vẹn giỏ hàng, mã tự tăng `#TAM-xx`, giờ lưu, chiết khấu và tổng tiền để phục hồi hoặc xóa an toàn. |
| **Inventory**| `Ingredient` | Danh mục nguyên vật liệu thô (Trà, sữa tươi, hạt cà phê, đường, bột kem béo...). |
| **Inventory**| `BranchStock` | Quản lý khối lượng tồn kho thực tế của nguyên liệu tại từng chi nhánh cùng mức tồn kho an toàn (`minThreshold`). |
| **Inventory**| `Recipe` | Bộ định lượng công thức pha chế cho từng món ăn tương ứng theo từng kích thước (Size). |
| **Inventory**| `StockTransaction`| Sổ cái ghi log biến động kho (Nhập hàng, Tự động trừ kho khi đơn bán hoàn tất, Hoàn kho khi Hủy/Void, Điều chỉnh thủ công). |
| **Branch** | `Branch` | Thông tin chi nhánh trong chuỗi (`code` như `CN01`, `name`, `address`, `phone`, `openTime`, `closeTime`, `wifiName`, `wifiPassword`, `isActive`). Đồng bộ trực tiếp lên hóa đơn in (`Receipt.tsx`), mã QR và Branch Switcher. |
| **Branch** | `BranchTable` | Danh sách bàn ăn thuộc từng chi nhánh (`branchId`, `tableNumber`, `name`, `area`, `capacity`, `status`: `AVAILABLE` / `OCCUPIED`), dùng để hiển thị sơ đồ bàn động và sinh mã QR gọi món. |
| **Reporting** | `ReportSnapshot` | Lưu vết các bản tổng hợp doanh thu thực thu, giá vốn BOM (`estimatedCogs`), lợi nhuận gộp (`grossProfit`), tổng số đơn và số liệu hủy/void theo kỳ lọc trên `reporting_db`. |
| **Reporting / AI** | `AiReportCache` | Lưu cache JSON kết quả phân tích của Google Gemini API theo `cacheKey` gắn kèm chữ ký dữ liệu thực tế (6 giờ) để tối ưu độ trễ và tiết kiệm quota API. |
| **Product** | `Category` | Danh mục phân loại thực đơn (`id` dạng `'C1'..'C4'`, `name`, `icon`, `displayOrder`) lưu trong `product_db`. |
| **Product** | `Topping` | Danh mục món thêm (`id` dạng `'T1'..'T8'`, `name`, `price`, `isAvailable`) lưu trong `product_db`. |
| **Product** | `Product` | Món ăn hoặc đồ uống trưng bày trên thực đơn điện tử (`id` dạng `'P1'..'P26'`, `categoryId`, `name`, `description`, `basePrice`, `imageUrl` lưu đường dẫn `secure_url` trên Cloudinary `pos_n70/products`, cùng 2 cột JSONB `sizes` và `availableToppings`). |
| **Product** | `BranchProductAvailability` | Bảng cấu hình tính sẵn có của món ăn tại chi nhánh (cho phép chi nhánh tạm tắt món khi hết nguyên liệu). |
| **Branch** | `Branch` | Định nghĩa chi nhánh cửa hàng vật lý trong chuỗi F&B. |
| **Branch** | `Table` | Định nghĩa bàn ăn trong sơ đồ nhà hàng phục vụ mô hình dùng bữa tại bàn (Dine-in). |
