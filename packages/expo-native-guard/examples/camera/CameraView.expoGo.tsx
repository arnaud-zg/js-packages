// What Expo Go shows instead: the same props, so the screen around it needs no change.
import { Text } from "react-native";

export const CameraView = ({ facing }: { facing: "front" | "back" }) => (
  <Text testID="camera-placeholder">{`no camera in Expo Go (${facing})`}</Text>
);
