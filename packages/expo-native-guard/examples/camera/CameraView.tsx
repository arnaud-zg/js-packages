// The real camera: a native module Expo Go cannot load. Here a stand-in, so the example runs anywhere.
import { Text } from "react-native";

export const CameraView = ({ facing }: { facing: "front" | "back" }) => (
  <Text testID="native-camera">{`camera, ${facing}`}</Text>
);
