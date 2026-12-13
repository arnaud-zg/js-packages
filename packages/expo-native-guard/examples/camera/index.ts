// Import CameraView from here: Expo Go gets the placeholder, a development build the real camera.
import { createExpoGoAwareComponent } from "expo-native-guard";

export const CameraView = createExpoGoAwareComponent("CameraView", {
  native: () => import("./CameraView"),
  expoGo: () => import("./CameraView.expoGo"),
});
