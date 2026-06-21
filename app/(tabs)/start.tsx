import * as Location from "expo-location";
import React, { useEffect, useRef, useState } from "react";
import {
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import MapView, { Marker, Polyline } from "react-native-maps";

type LatLng = {
  latitude: number;
  longitude: number;
};

export default function HomeScreen() {
  const [location, setLocation] = useState<LatLng | null>(null);
  const mapRef = useRef<MapView>(null);

  const [bikeRoute, setBikeRoute] = useState<LatLng[]>([]);

  const [destination, setDestination] = useState("");
  const [destinationPoint, setDestinationPoint] = useState<LatLng | null>(null);
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [selectedDestination, setSelectedDestination] = useState<LatLng | null>(
    null,
  );

  const ORS_KEY =
    "eyJvcmciOiI1YjNjZTM1OTc4NTExMTAwMDFjZjYyNDgiLCJpZCI6IjRjYThjZGE4MDM4ODRhZmI4ZGYyMzViZmE4YTcwYjg4IiwiaCI6Im11cm11cjY0In0=";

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

  const fetchRoute = async (
    profile: string,
    start: LatLng,
    target: { latitude: number; longitude: number },
    apiKey: string,
  ) => {
    const response = await fetch(
      `https://api.openrouteservice.org/v2/directions/${profile}/geojson`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: apiKey,
        },
        body: JSON.stringify({
          coordinates: [
            [start.longitude, start.latitude],
            [target.longitude, target.latitude],
          ],
          extra_info: ["surface", "waytype", "roadaccessrestrictions"],
        }),
      },
    );

    return response.json();
  };

  const searchPlaces = async (text: string) => {
    if (!text.trim() || !location) {
      setSearchResults([]);
      return;
    }

    const response = await fetch(
      `https://api.openrouteservice.org/geocode/search?text=${encodeURIComponent(
        text,
      )}&size=10&boundary.country=CH&focus.point.lat=${location.latitude}&focus.point.lon=${location.longitude}`,
      {
        headers: {
          Authorization: ORS_KEY,
        },
      },
    );

    const data = await response.json();

    console.log("Suche:", JSON.stringify(data, null, 2));

    const places = data.features.map((item: any) => ({
      name: item.properties.label,
      latitude: item.geometry.coordinates[1],
      longitude: item.geometry.coordinates[0],
    }));

    setSearchResults(places);
  };

  const getBikeRoute = async () => {
    if (!location) {
      console.log("Keine Location");
      return;
    }

    if (!selectedDestination) {
      console.log("Kein Ziel ausgewählt");
      return;
    }

    try {
      const target = selectedDestination;

      setDestinationPoint({
        latitude: target.latitude,
        longitude: target.longitude,
      });

      // 1. normale Fahrradroute zuerst
      const regularData = await fetchRoute(
        "cycling-regular",
        location,
        target,
        ORS_KEY,
      );

      console.log("ORS:", JSON.stringify(regularData, null, 2));

      if (!regularData.features?.length) {
        console.log("Keine Route gefunden");
        return;
      }

      // 2. Wegtypen analysieren
      let mountainScore = 0;

      const extras = regularData.features[0]?.properties?.extras;

      const roadRestrictions = extras?.roadaccessrestrictions?.values || [];

      console.log(
        "Road Restrictions:",
        JSON.stringify(roadRestrictions, null, 2),
      );

      console.log("Extras:", JSON.stringify(extras, null, 2));

      if (extras?.surface?.values) {
        for (const surface of extras.surface.values) {
          const surfaceType = surface[2];

          // unbefestigte Wege bevorzugen
          if (
            surfaceType === 3 ||
            surfaceType === 4 ||
            surfaceType === 5 ||
            surfaceType === 6
          ) {
            mountainScore += 5;
          }
        }
      }

      if (extras?.roadaccessrestrictions?.values) {
        mountainScore += extras.roadaccessrestrictions.values.length * 3;
      }
      console.log("Mountain Score:", mountainScore);

      // 3. Profil wählen
      const profile =
        mountainScore > 20 ? "cycling-mountain" : "cycling-regular";

      console.log("Profil:", profile);

      // 4. Falls MTB neu berechnen
      const finalData =
        profile === "cycling-mountain"
          ? await fetchRoute("cycling-mountain", location, target, ORS_KEY)
          : regularData;

      if (!finalData.features?.length) {
        console.log("Keine finale Route");
        return;
      }

      // 5. Linie für Karte
      const coords = finalData.features[0].geometry.coordinates;

      const points = coords.map((point: number[]) => ({
        latitude: point[1],
        longitude: point[0],
      }));

      setBikeRoute(points);

      mapRef.current?.fitToCoordinates(points, {
        edgePadding: {
          top: 50,
          right: 50,
          bottom: 50,
          left: 50,
        },
        animated: true,
      });
    } catch (error) {
      console.log("ROUTEN FEHLER:", error);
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
        region={{
          latitude: location.latitude,
          longitude: location.longitude,
          latitudeDelta: 0.01,
          longitudeDelta: 0.01,
        }}
        showsUserLocation
      >
        {destinationPoint && (
          <Marker coordinate={destinationPoint} title="Ziel" pinColor="red" />
        )}

        <Marker coordinate={location} />

        {/* berechnete Fahrrad Route */}
        <Polyline coordinates={bikeRoute} strokeWidth={5} strokeColor="green" />
      </MapView>

      <View style={styles.panel}>
        <TextInput
          placeholder="Ziel eingeben (z.B. Horben)"
          value={destination}
          onChangeText={(text) => {
            setDestination(text);

            searchPlaces(text);
          }}
          style={styles.input}
        />

        {searchResults.map((item, index) => (
          <TouchableOpacity
            key={index}
            onPress={() => {
              setSearchResults([]);

              setSelectedDestination({
                latitude: item.latitude,
                longitude: item.longitude,
              });

              setDestinationPoint({
                latitude: item.latitude,
                longitude: item.longitude,
              });

              setDestination(item.name);
            }}
            style={{
              padding: 10,
              borderBottomWidth: 1,
              borderColor: "#ddd",
            }}
          >
            <Text>{item.name}</Text>
          </TouchableOpacity>
        ))}

        <TouchableOpacity
          onPress={getBikeRoute}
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
            {"Fahrrad Route"}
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
  input: {
    borderWidth: 1,
    borderColor: "#ccc",
    borderRadius: 8,
    padding: 10,
    backgroundColor: "white",
  },
});
