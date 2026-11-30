import { Text } from "react-native";

export const CameraView = ({ side }: { side: "front" | "back" }) => (
  <Text testID="expo-go">{side}</Text>
);
