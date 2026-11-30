import { Text } from "react-native";

export const CameraView = ({ facing }: { facing: "front" | "back" }) => (
  <Text testID="expo-go">{facing}</Text>
);
