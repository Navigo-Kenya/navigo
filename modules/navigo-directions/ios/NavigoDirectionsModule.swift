// NavigoDirectionsModule.swift
//
// Apple Maps hands directions to a routing app (Navigo, for transit in Kenya)
// as a URL only MapKit can read: MKDirectionsRequest. This reads it into the
// two ends, for app/+native-intent.tsx to open the route screen.
import ExpoModulesCore
import MapKit

public class NavigoDirectionsModule: Module {
    public func definition() -> ModuleDefinition {
        Name("NavigoDirections")

        Function("isDirectionsRequest") { (url: String) -> Bool in
            guard let u = URL(string: url) else { return false }
            return MKDirections.Request.isDirectionsRequest(u)
        }

        /// { from: {lat, lng, name, current} | null, to: {...} | null }, or nil when it isn't one.
        Function("parseDirectionsRequest") { (url: String) -> [String: Any]? in
            guard let u = URL(string: url), MKDirections.Request.isDirectionsRequest(u) else { return nil }
            let request = MKDirections.Request(contentsOf: u)
            return [
                "from": NavigoDirectionsModule.point(request.source) as Any,
                "to": NavigoDirectionsModule.point(request.destination) as Any,
            ]
        }
    }

    private static func point(_ item: MKMapItem?) -> [String: Any]? {
        guard let item = item else { return nil }
        if item.isCurrentLocation { return ["current": true] }
        let c = item.placemark.coordinate
        return ["lat": c.latitude, "lng": c.longitude, "name": item.name ?? "", "current": false]
    }
}
