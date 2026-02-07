import cv2
import numpy as np
import json
import os

def generate_hitbox():
    all_data = {}
    
    for i in range(1, 13):
        image_name = f'inu{i}.png'
        image_path = os.path.join(os.path.dirname(__file__), 'gazou', image_name)
        if not os.path.exists(image_path): continue

        img = cv2.imread(image_path, cv2.IMREAD_UNCHANGED)
        if img is None or img.shape[2] < 4: continue

        # 1. 形状解析 (高精度)
        alpha = img[:, :, 3]
        _, thresh = cv2.threshold(alpha, 30, 255, cv2.THRESH_BINARY)
        contours, _ = cv2.findContours(thresh, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if not contours: continue
        cnt = max(contours, key=cv2.contourArea)
        
        epsilon = 0.005 * cv2.arcLength(cnt, True)
        approx = cv2.approxPolyDP(cnt, epsilon, True)

        # 2. 頂点座標を生データ(0-511)として保存
        vertices = []
        for point in approx:
            vertices.append({"x": float(point[0][0]), "y": float(point[0][1])})

        # 3. この画像の「最大半径」を計算
        M = cv2.moments(cnt)
        cX = M["m10"] / M["m00"] if M["m00"] != 0 else 256
        cY = M["m01"] / M["m00"] if M["m00"] != 0 else 256
        dists = [np.sqrt((p[0][0]-cX)**2 + (p[0][1]-cY)**2) for p in approx]
        max_r = max(dists) if dists else 1

        all_data[i-1] = {
            "vertices": vertices,
            "max_r": float(max_r)
        }

    output_path = os.path.join(os.path.dirname(__file__), 'vertices.js')
    with open(output_path, 'w') as f:
        f.write(f"window.hitboxDataArray = {json.dumps(all_data)};")
    
    print("Success! High-precision raw data generated for 12 images.")

if __name__ == "__main__":
    generate_hitbox()
