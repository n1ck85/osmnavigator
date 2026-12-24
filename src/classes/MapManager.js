import { DEBUG } from '../config.js';
import 'leaflet';
import { MaptilerLayer } from "@maptiler/leaflet-maptilersdk";
import 'leaflet-gpx';

import TileUtil from './utils/TileUtil.js';

export class MapManager {
    constructor(containerId) {
        this.mapStyle = 'outdoor-v2';
        this.tileSetId = 'outdoor';
        this.mapTilerApiKey = 'MCXdEISVVJdUnViMkSeS';
        this.map = null;
        this.rotationPane = null;
        this.vectorLayer = null;
        this.containerId = containerId || 'map';
        this.userMarker = null;
        this.accuracyCircle = null;
        this.navigationManager = null;
        this.deviceManager = null;
        // this.polyline = null;
        this.gpxManager = null;
        this.infoBoxes = {};

        this.initializeMap();

        this.createButtonControl('gpx-upload', 'topleft', '<i class="bi bi-file-earmark-arrow-up"></i>', 'file');
        this.createButtonControl('navigate', 'topleft', '<i class="bi bi-signpost-split"></i>');
        this.createButtonControl('follow-user', 'topleft', '<i class="bi bi-crosshair2"></i>');
        this.createButtonControl('wake-lock', 'topleft', '<i class="bi bi-eye"></i>');
        this.createButtonControl('map-rotate', 'topleft', '<i class="bi bi-compass"></i>');

        this.createInfoBox('gps-accuracy', 'bottomleft', '<span>GPS Accuracy: <span id="accuracy-value"></span>');

        this.map.addEventListener('dragstart', () => {
            this.navigationManager.stopFollowingUser();
            // Disable map-rotation when user drags the map 
            if(this.deviceManager.rotateMap) {
                document.getElementById('map-rotate').click();
            }
        });
    }

    setManagers(managers) {
        this.gpxManager = managers[0];
        this.navigationManager = managers[1];
        this.deviceManager = managers[2];
    }

    centerTransformOriginToMarker() {
        if (!this.rotationPane || !this.map) return;

        const markerPosition = this.userMarker
            ? this.userMarker.getLatLng()
            : this.map.getCenter();
        const point = this.map.latLngToContainerPoint(markerPosition);
        this.rotationPane.style.transformOrigin = `${point.x}px ${point.y}px`;
    }

    setTilePadding(padding) {
        this.vectorLayer.options.padding = padding;
        this.map.fire('move');
    }

    initializeMap() {
        this.map = L.map(this.containerId, {
            maxZoom: 19,
            maxNativeZoom: 16,
            minZoom: 3,
            //prefix: false,
            //attributionControl: false,
        }).setView([0, 0], 17);

        const mapPane = this.map.getPanes().mapPane;
        const parent = mapPane.parentNode;
        this.rotationPane = L.DomUtil.create('div', 'leaflet-rotation-pane', parent);
        parent.insertBefore(this.rotationPane, mapPane);
        this.rotationPane.style.position = 'absolute';
        this.rotationPane.style.inset = '0';
        this.rotationPane.style.zIndex = '400';
        this.rotationPane.appendChild(mapPane);

        this.map.on('move', () => this.centerTransformOriginToMarker());

        // Create a MapTiler vector layer inside Leaflet
        this.vectorLayer = new MaptilerLayer({
            style: this.mapStyle,
            apiKey: this.mapTilerApiKey,
            padding: 0.1,
        }).addTo(this.map);

        this.map.attributionControl._attributions = {};  // internal reset
        this.map.attributionControl.addAttribution(
            `<a href="https://www.maptiler.com">
                <img src="https://api.maptiler.com/resources/logo.svg" alt="MapTiler logo">
                </a>
                <br>
                © OpenStreetMap contributors`
        );

        //remove maplibre attribution control
        const attribControl = this.vectorLayer._maptilerMap._controls.find(
            c => c._container?.classList?.contains('maplibregl-ctrl-attrib')
        );
        attribControl && this.vectorLayer._maptilerMap.removeControl(attribControl);
    }

    createUserMarker(latlng) {
        const orientationClass = this.deviceManager.getPreference('useCompass') === false
            ? ''
            : 'orientation-active';
        const headingIcon = L.divIcon({
            className: "",
            html: `<div id="heading-marker" class="my-location ${orientationClass}"></div>`,
            iconSize: [32, 32],
            iconAnchor: [16, 16]
        });

        this.userMarker = L.marker(latlng, { icon: headingIcon }).addTo(this.map);
    }

    createAccuracyCircle(latlng, radius) {
        this.accuracyCircle = L.circle(latlng, {
            radius: radius,
            color: 'blue',
            fillOpacity: 0.1
        }).addTo(this.map);
    }

    createButtonControl(id, position, html, type) {
        const ButtonControl = L.Control.extend({
            options: {
                position: position
            },
            onAdd: function () {
                const container = L.DomUtil.create('div', 'leaflet-bar leaflet-control');
                container.style.overflow = 'hidden';
                const button = L.DomUtil.create('span', '', container);
                button.id = id;
                button.innerHTML = html;
                button.style.cursor = 'pointer';
                button.style.backgroundColor = 'white';
                button.style.padding = '6px';
                button.style.fontSize = '18px';
                button.style.lineHeight = '30px';

                if (type === 'file') {
                    button.type = 'file';
                    button.addEventListener('click', (e) => {
                        const fileInput = document.getElementById(`${id}-input`);
                        fileInput.click();
                    });
                }
                else {
                    button.href = '#';
                }
                return container;
            }
        });

        this.map.addControl(new ButtonControl());
    }

    createInfoBox(id, position, content, timeout) {
        // Remove any existing box with this ID
        if (this.infoBoxes[id]) {
            this.map.removeControl(this.infoBoxes[id]);
            delete this.infoBoxes[id];
        }

        const InfoControl = L.Control.extend({
            options: {
                position
            },

            onAdd: function () {
                const container = L.DomUtil.create(
                    'div',
                    'leaflet-bar leaflet-control'
                );

                const info = L.DomUtil.create('div', '', container);

                info.id = id;
                info.innerHTML = content;
                info.style.backgroundColor = 'white';
                info.style.padding = '1px 2px';
                info.style.borderRadius = '4px';

                return container;
            }
        });

        const infoBox = new InfoControl();

        this.infoBoxes[id] = infoBox;

        this.map.addControl(infoBox);

        if (timeout) {
            setTimeout(() => {

                // Only remove if this is still the active box
                if (this.infoBoxes[id] === infoBox) {
                    this.map.removeControl(infoBox);
                    delete this.infoBoxes[id];
                }

            }, timeout);
        }

        return infoBox;
    }

    updateUserMarker(latlng, accuracy) {
        this.userMarker.setLatLng(latlng);
        this.accuracyCircle.setLatLng(latlng).setRadius(accuracy);
    }

    distance(latlng1, latlng2) {
        return this.map.distance(latlng1, latlng2);
    }

    fitBounds(bounds) {
        this.map.fitBounds(bounds);
    }

    panTo(latlng) {
        this.map.panTo(latlng);
    }

    clearLayer(layer){
        this.map.removeLayer(layer);
    }

    getClosestTrackPoint(currentPos, trkpts) {
        let closest = null;
        let minDist = Infinity;

        trkpts.forEach(trkpt => {
            const dist = this.distance(
                L.latLng(currentPos.lat, currentPos.lng),
                L.latLng(trkpt.lat, trkpt.lon)
            );

            if (dist < minDist) {
                minDist = dist;
                closest = trkpt;
            }
        });

        return { closestTrkpt: closest, dist: minDist };
    }

    getCurrentPolyline() {
        let polyline = null;
        this.map.eachLayer(l => {
            if (l instanceof L.Polyline) {
                //get the polyline with the specified classname
                if (l.options.className === 'route-line') {
                    polyline = l.getLatLngs().map(p => ({ lat: p.lat, lng: p.lng }));
                }
            }
        });
        return polyline;
    }

    getClosestPointOnPolyline(latlng) {
        const targetPoint = this.map.latLngToLayerPoint(latlng);
        const latlngs = this.getCurrentPolyline();

        let closest = null;
        let closestIndex = null;
        let closestFraction = 0;
        let minDist = Infinity;

        for (let i = 0; i < latlngs.length - 1; i++) {
            const p1 = this.map.latLngToLayerPoint(latlngs[i]);
            const p2 = this.map.latLngToLayerPoint(latlngs[i + 1]);

            const candidate = L.LineUtil.closestPointOnSegment(targetPoint, p1, p2);
            const dist = targetPoint.distanceTo(candidate);

            if (dist < minDist) {
                minDist = dist;
                closest = candidate;
                closestIndex = i;

                // compute fraction along segment
                const segLen = p1.distanceTo(p2);
                const userLen = p1.distanceTo(candidate);
                closestFraction = segLen === 0 ? 0 : (userLen / segLen);
            }
        }

        return {
            index: closestIndex,
            fraction: closestFraction,
            latlng: this.map.layerPointToLatLng(closest),
            distanceMeters: latlng.distanceTo(this.map.layerPointToLatLng(closest))
        };
    }

    cacheTilesForBounds(bounds) { 
        const minZoom = this.map.getMinZoom(); //10
        const maxZoom = /*this.map.getMaxZoom();*/16;
        //console.log(minZoom,maxZoom);
        const template = `https://api.maptiler.com/tiles/${this.tileSetId}/{z}/{x}/{y}?key=${this.mapTilerApiKey}`;

        const urls = TileUtil.generateForAllZooms(bounds, minZoom, maxZoom, template);
        
        //console.log('caching urls');
        TileUtil.sendToServiceWorker(urls);
    }

}