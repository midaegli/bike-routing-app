import * as Location from "expo-location";
import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import MapView, { Marker, Polyline } from "react-native-maps";

type LatLng = {
  latitude: number;
  longitude: number;
};

export default function Explore() {
  const [location, setLocation] = useState<LatLng | null>(null);
  const [route, setRoute] = useState<LatLng[]>([]);
  const [tracking, setTracking] = useState(false);
  const [showBikeRoutes, setShowBikeRoutes] = useState(false);
  const mapRef = useRef<MapView>(null);
  const locationSubscription = useRef<Location.LocationSubscription | null>(
    null,
  );
  const [bikeWays, setBikeWays] = useState<LatLng[][]>([]);

  useEffect(() => {
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();

      if (status !== "granted") {
        console.log("Keine Berechtigung");
        return;
      }

      const current = await Location.getCurrentPositionAsync({});
      setLocation({
        latitude: current.coords.latitude,
        longitude: current.coords.longitude,
      });
    })();
  }, []);

  const startTracking = async () => {
    setTracking(true);

    locationSubscription.current = await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.High,
        distanceInterval: 5,
      },
      (pos) => {
        const point = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        };

        setLocation(point);
        setRoute((prev) => [...prev, point]);
      },
    );
  };

  const stopTracking = () => {
    locationSubscription.current?.remove();
    locationSubscription.current = null;
    setTracking(false);
  };

  const loadBikeWays = async () => {
    console.log("START loadBikeWays");

    if (!location) {
      console.log("Keine Location");
      return;
    }
    const query = `
[out:json][timeout:25];

(
way["highway"="cycleway"](around:2000,${location.latitude},${location.longitude});
way["highway"="path"]["bicycle"](around:2000,${location.latitude},${location.longitude});
way["highway"="track"]["bicycle"](around:2000,${location.latitude},${location.longitude});
way["bicycle"="yes"](around:2000,${location.latitude},${location.longitude});
way["bicycle"="designated"](around:2000,${location.latitude},${location.longitude});
);

out geom;
`;

    console.log("QUERY:", query);

    try {
      console.log("FETCH START");

      console.log("URL TEST:", "https://overpass.kumi.systems/api/interpreter");
      const url =
        "https://overpass.kumi.systems/api/interpreter?data=" +
        encodeURIComponent(query);

      console.log("URL:", url);

      const response = await fetch(url);
      console.log("STATUS:", response.status);

      const text = await response.text();

      console.log("ANTWORT:", text.substring(0, 300));

      if (!text.startsWith("{")) {
        console.log("Kein JSON bekommen");
        return;
      }

      const data = JSON.parse(text);

      const ways = data.elements
        .filter((element: any) => element.geometry)
        .map((element: any) =>
          element.geometry.map((point: any) => ({
            latitude: point.lat,
            longitude: point.lon,
          })),
        );

      console.log("GEFUNDEN:", ways.length);
      console.log("ERSTER WEG:", ways[0]);

      setBikeWays(ways);
    } catch (error) {
      console.log("FEHLER:", error);
    }
  };

  if (!location) {
    return (
      <View style={styles.center}>
        <Text>Lade GPS...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <MapView
        ref={mapRef}
        style={styles.map}
        initialRegion={{
          ...location,
          latitudeDelta: 0.01,
          longitudeDelta: 0.01,
        }}
        showsUserLocation
      >
        <Marker coordinate={location} />

        <Polyline coordinates={route} strokeWidth={4} />

        {showBikeRoutes &&
          bikeWays.map((way, index) => (
            <Polyline
              key={index}
              coordinates={way}
              strokeWidth={3}
              strokeColor="blue"
            />
          ))}
      </MapView>

      <View style={styles.panel}>
        <TouchableOpacity
          onPress={tracking ? stopTracking : startTracking}
          style={{
            backgroundColor: "#007AFF",
            paddingVertical: 12,
            paddingHorizontal: 20,
            borderRadius: 8,
            alignItems: "center",
          }}
        >
          <Text
            style={{
              color: "white",
              fontSize: 16,
              fontWeight: "600",
            }}
          >
            {tracking ? "Stop Tracking" : "Start Tour"}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={async () => {
            if (!showBikeRoutes) {
              await loadBikeWays();
            }

            setShowBikeRoutes((prev) => !prev);
          }}
          style={{
            backgroundColor: "#007AFF",
            paddingVertical: 12,
            paddingHorizontal: 20,
            borderRadius: 8,
            alignItems: "center",
          }}
        >
          <Text
            style={{
              color: "white",
              fontSize: 16,
              fontWeight: "600",
            }}
          >
            {showBikeRoutes ? "Fahrradwege ausblenden" : "Fahrradwege anzeigen"}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { flex: 1 },
  panel: {
    padding: 10,
    backgroundColor: "white",
    flexDirection: "column",
    gap: 10,
  },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
});
