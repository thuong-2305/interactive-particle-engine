# Hệ thống Hạt GPGPU Tương tác bằng Cử chỉ Tay (Hand Tracking GPU Particle System)

Dự án này là một hệ thống mô phỏng hạt thời gian thực hiệu năng cao chạy trực tiếp trên GPU (GPGPU) sử dụng **Three.js**, **React Three Fiber (R3F)**, và **MediaPipe Hands** để phát hiện cử chỉ tay thông qua Webcam. Các hạt phản hồi linh hoạt với từng khớp tay, chuyển động vuốt, và các cử chỉ đặc trưng để tạo ra hiệu ứng nghệ thuật thị giác (visual art) ấn tượng.

---

## Video demo

https://github.com/user-attachments/assets/3f49978d-56c6-4a71-a524-3d2062dfa03c

---

## 📌 Các Tính năng Nổi bật

- ⚡ **Mô phỏng GPGPU FBO:** Sử dụng `GPUComputationRenderer` của Three.js để tính toán vị trí và vận tốc của hàng ngàn hạt trực tiếp trên GPU thông qua các texture nổi (Floating-point Textures).
- 🖐️ **Theo dõi Tay Thời gian thực:** Tích hợp MediaPipe Hands để bắt 21 khớp xương tay từ camera độ trễ cực thấp.
- 📐 **Thuật toán Ánh xạ Tọa độ Chính xác:** Chuyển đổi tọa độ chuẩn hóa $[0, 1]$ từ MediaPipe sang không gian 3D tương thích hoàn toàn với góc nhìn Camera (Perspective Camera Viewport).
- 🎭 **Nhận dạng 5 Cử chỉ Đặc trưng:**
  - **Fist (Nắm tay):** Gom hạt lại tạo thành một Vòng tròn Phép thuật (Magic Circle) chuyển động quanh lòng bàn tay.
  - **Peace (Tay chữ V):** Kích hoạt chế độ mưa hạt rơi tự do (Light Rain) bị ảnh hưởng bởi trọng lực và gió.
  - **Open Hand (Bàn tay xòe):** Tạo ra sóng xung kích đẩy các hạt ra xa tâm bàn tay (Explosion).
  - **Pointing (Ngón trỏ chỉ):** Tạo lốc xoáy hạt cục bộ bao quanh đầu ngón tay (Touch Vortex).
  - **Default (Trạng thái tĩnh/Khác):** Các hạt tự do cuộn xoáy hữu cơ theo trường lực nhiễu Curl Noise xung quanh bàn tay.
- 💨 **Tương tác Động học (Swipe Motion):** Khi dịch chuyển tay nhanh, lực đẩy quán tính được áp dụng để kéo theo các vệt hạt bay theo hướng vuốt tay.
- 🌌 **Chiều sâu Đồ họa Cao cấp:**
  - Hiệu ứng Bloom phát sáng rực rỡ với gói hậu kỳ `@react-three/postprocessing`.
  - Phông nền sao đêm nhấp nháy động sinh động (Starfield background).
  - Định hình hạt theo dạng viên nang/vệt chuyển động (capsule segment) định hướng theo vector vận tốc.

---

## 🛠️ Nguyên lý Hoạt động & Thuật toán

### 1. Quy trình Mô phỏng GPGPU (General-Purpose Computing on GPU)
Thay vì cập nhật vị trí của hàng vạn hạt trên CPU (gây nghẽn cổ chai CPU-to-GPU), dự án lưu trữ tọa độ và vận tốc của hạt vào hai Texture hai chiều:
- **`texturePosition`**: Lưu tọa độ $X, Y, Z$ của mỗi hạt dưới dạng màu sắc $R, G, B$.
- **`textureVelocity`**: Lưu vector vận tốc $Vx, Vy, Vz$ của mỗi hạt.

Trong mỗi khung hình (`useFrame`):
1. Đọc dữ liệu từ hai texture cũ.
2. Chạy Shader tính toán vận tốc mới (`velocityShader.glsl`) dựa trên các lực tương tác (Tay, Noise, Trọng lực).
3. Chạy Shader tính toán vị trí mới (`positionShader.glsl`) bằng cách cộng dồn vận tốc nhân với Delta Time.
4. Đẩy kết quả vào cặp Render Targets mới (FBO swapping).
5. Shader vẽ (`vertexShader.glsl`) sử dụng tọa độ của các hạt để hiển thị chúng lên màn hình dưới dạng các Point Sprites.

```
+--------------------+
|  MediaPipe Hands   | -> Phát hiện tọa độ khớp tay trên CPU
+--------------------+
          | (Ánh xạ không gian 3D qua coordinateMapper.ts)
          v
+--------------------+
|  ParticleSystem    | -> Cập nhật các Uniforms (Khớp tay, Cử chỉ, Thời gian)
+--------------------+
          |
          v   [GPGPU Compute Step]
+-----------------------------------------------------------+
|  velocityShader.glsl  <-- Đọc Vị trí & Vận tốc cũ         |
|                       --> Tính toán Lực & Vận tốc mới     |
+-----------------------------------------------------------+
          |
          v
+-----------------------------------------------------------+
|  positionShader.glsl  <-- Cộng dồn: Vị trí mới = cũ + V*dt|
+-----------------------------------------------------------+
          |
          v   [Render Step]
+-----------------------------------------------------------+
|  vertexShader.glsl    <-- Định vị hạt từ Texture vị trí   |
|  fragmentShader.glsl  <-- Vẽ hình dạng capsule & Phát sáng |
+-----------------------------------------------------------+
```

### 2. Ánh xạ Tọa độ Khớp Tay sang 3D
Tọa độ trả về từ MediaPipe nằm trong khoảng $[0, 1]$ tương ứng với khung hình 2D của camera. Để đưa tay vào đúng vị trí của các hạt trong không gian 3D, hàm `mapHandLandmark` thực hiện:
1. Xác định hướng nhìn của camera và tính toán khoảng cách từ camera đến gốc tọa độ 3D.
2. Dùng lượng giác tính toán chiều cao và chiều rộng thực tế của màn hình (viewport) tại khoảng cách đó:
   $$\text{Height} = 2 \times \tan\left(\frac{\text{FOV}}{2}\right) \times \text{Distance}$$
   $$\text{Width} = \text{Height} \times \text{Aspect Ratio}$$
3. Nội suy tọa độ tay từ $[0, 1]$ sang khoảng $[-\text{Width}/2, \text{Width}/2]$ và $[-\text{Height}/2, \text{Height}/2]$, lật gương trục X để chuyển động tự nhiên như soi gương.
4. Chuyển đổi tọa độ từ hệ quy chiếu cục bộ của Camera sang hệ tọa độ Thế giới (World Space).

### 3. Thuật toán Nhận diện Cử chỉ
Hàm `detectGesture` trong `coordinateMapper.ts` sử dụng giải pháp phi xoay (rotation-invariant) bằng cách tính khoảng cách Euclid giữa cổ tay (wrist) và đỉnh các ngón tay, so sánh với tỷ lệ gốc của lòng bàn tay (khoảng cách từ cổ tay tới gốc ngón giữa) để xác định ngón tay nào đang xòe hay cụp:
- **Tất cả ngón cụp:** Fist (Nắm tay) -> Chế độ 1.0.
- **Trỏ & Giữa xòe, Áp út & Út cụp:** Peace (Chữ V) -> Chế độ 2.0.
- **Tất cả ngón xòe:** Open Hand -> Chế độ 3.0.
- **Chỉ ngón Trỏ xòe:** Pointing -> Chế độ 5.0.

---

## 💻 Hướng dẫn Cài đặt & Phát triển

### Yêu cầu hệ thống
- **Node.js** (Khuyến nghị bản LTS v18 trở lên).
- Thiết bị có camera/webcam và trình duyệt hỗ trợ WebGL.

### Các bước khởi chạy

1. **Tải mã nguồn và cài đặt các gói phụ thuộc:**
   ```bash
   npm install
   ```

2. **Khởi động server phát triển tại môi trường local:**
   ```bash
   npm run dev
   ```
   *Mở trình duyệt truy cập đường dẫn được hiển thị trên console (thường là `http://localhost:5173`).*

3. **Xây dựng ứng dụng tối ưu cho sản xuất (Production Build):**
   ```bash
   npm run build
   ```

4. **Kiểm tra chất lượng code bằng Oxlint (Siêu nhanh):**
   ```bash
   npm run lint
   ```

---

## ⚡ Công nghệ Sử dụng

- **React 19 & TypeScript:** Đảm bảo cấu trúc code chặt chẽ, an toàn dữ liệu.
- **Vite:** Công cụ build siêu tốc thế hệ mới.
- **Three.js & React Three Fiber (R3F):** Engine đồ họa 3D mạnh mẽ nhất trên trình duyệt web.
- **MediaPipe Hands:** Giải pháp AI bắt khớp tay gọn nhẹ của Google chạy trực tiếp qua WebAssembly.
- **Tailwind CSS:** Thiết kế giao diện overlays trực quan, mượt mà.
