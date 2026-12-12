# Biểu đồ hoạt động tổng quát gợi ý trạm sạc

```mermaid
flowchart TD
    subgraph DRIVER["Khách hàng"]
        START((●)) --> INPUT("Nhập thông tin chuyến đi<br/>và bấm Gợi ý")
        RESULT("Xem kết quả") --> FINISH((◉))
    end

    subgraph SYSTEM["Hệ thống ChargeOps"]
        CHECK{"Thông tin hợp lệ?"}
        MODE{"Xác định trường hợp<br/>theo pin và tuyến đường"}
        INVALID("Báo lỗi dữ liệu")
        LOW("Thông báo pin thấp")
        NEAR("Tìm trạm quanh điểm đi")
        DIRECT("Báo có thể đi thẳng<br/>và tìm trạm tùy chọn quanh đích")
        ONE("Tìm trạm có thể ghé sạc<br/>và đi tiếp đến đích")
        MULTI(["A — Lập hành trình nhiều điểm dừng"])
        RANK("Lọc và xếp hạng trạm<br/>Trả kết quả theo trường hợp")

        CHECK -->|Không| INVALID
        CHECK -->|Có| MODE
        MODE -->|Pin ở mức dự phòng hoặc thấp hơn| LOW
        MODE -->|Không có điểm đến| NEAR
        MODE -->|Đủ pin đi thẳng| DIRECT
        MODE -->|Xét một điểm sạc| ONE
        MODE -->|Cần nhiều điểm sạc| MULTI
        NEAR --> RANK
        DIRECT --> RANK
        ONE --> RANK
    end

    INPUT --> CHECK
    INVALID --> RESULT
    LOW --> RESULT
    RANK --> RESULT
```

Nếu danh sách trạm rỗng, hệ thống vẫn trả kết quả theo trường hợp. Nút **A** nối sang biểu đồ lập hành trình nhiều điểm dừng.
