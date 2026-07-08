function createGraphvizCore(containerSelector) {
  const container = document.querySelector(containerSelector);
  let $nodes = $();
  let $edges = $();
  let $clusters = $();
  let nodesByName = {};
  let edgesByName = {};
  let clustersByName = {};
  let downstreamByName = new Map();
  let upstreamByName = new Map();
  let downstreamEdgesByName = new Map();
  let upstreamEdgesByName = new Map();
  let zoomBehavior;
  let zoomSelection;
  let originalTransform = d3.zoomIdentity;
  let graphGroup;
  let zoomLayer;

  function getMainSvg() {
    return container ? container.querySelector("svg") : null;
  }

  function getMainGraphGroup() {
    return graphGroup;
  }

  function getZoomLayer() {
    return zoomLayer || graphGroup;
  }

  function getElementName(element) {
    return element ? element.getAttribute("data-name") : undefined;
  }

  function normalizeEndpoint(value) {
    return (value || "").replace(/:[snew][ew]?$/g, "");
  }

  function parseEdgeName(name) {
    const directed = name.indexOf("->");
    if (directed >= 0) {
      return {
        source: normalizeEndpoint(name.slice(0, directed)),
        target: normalizeEndpoint(name.slice(directed + 2)),
      };
    }

    const undirected = name.indexOf("--");
    if (undirected >= 0) {
      return {
        source: normalizeEndpoint(name.slice(0, undirected)),
        target: normalizeEndpoint(name.slice(undirected + 2)),
      };
    }

    return undefined;
  }

  function readTitle(element) {
    const title = element.querySelector(":scope > title");
    if (!title) {
      return "";
    }

    const text = title.textContent || "";
    title.remove();
    return text;
  }

  function addToMapSet(map, key, value) {
    if (!map.has(key)) {
      map.set(key, new Set());
    }
    map.get(key).add(value);
  }

  function addToNamedArray(map, key, value) {
    if (!map[key]) {
      map[key] = [];
    }
    map[key].push(value);
  }

  function collectLinked(name, direction, includeEdges, visited) {
    const result = $();
    if (!name || visited.has(`${direction}:${name}`)) {
      return result;
    }

    visited.add(`${direction}:${name}`);
    const linkedNames = direction === "downstream"
      ? downstreamByName.get(name)
      : upstreamByName.get(name);

    if (includeEdges) {
      const linkedEdges = direction === "downstream"
        ? downstreamEdgesByName.get(name)
        : upstreamEdgesByName.get(name);
      (linkedEdges || []).forEach((edge) => result.push(edge));
    }

    if (!linkedNames) {
      return result;
    }

    linkedNames.forEach((linkedName) => {
      const linkedNode = nodesByName[linkedName];
      if (linkedNode && !visited.has(`${direction}:${linkedName}`)) {
        result.push(linkedNode);
        result.push(...collectLinked(linkedName, direction, includeEdges, visited).toArray());
      }
    });

    return result;
  }

  function indexSvg() {
    const svg = getMainSvg();
    const graph = svg ? svg.querySelector("g.graph") || svg.querySelector("g") : null;
    if (!svg || !graph) {
      $nodes = $();
      $edges = $();
      $clusters = $();
      nodesByName = {};
      edgesByName = {};
      clustersByName = {};
      downstreamByName = new Map();
      upstreamByName = new Map();
      downstreamEdgesByName = new Map();
      upstreamEdgesByName = new Map();
      graphGroup = undefined;
      zoomLayer = undefined;
      return;
    }

    graphGroup = graph;

    const graphTitle = graph.querySelector(":scope > title");
    if (graphTitle) {
      graph.setAttribute("data-name", graphTitle.textContent || "");
      graphTitle.remove();
    }

    $nodes = $(graph.querySelectorAll("g.node"));
    $edges = $(graph.querySelectorAll("g.edge"));
    $clusters = $(graph.querySelectorAll("g.cluster"));
    nodesByName = {};
    edgesByName = {};
    clustersByName = {};
    downstreamByName = new Map();
    upstreamByName = new Map();
    downstreamEdgesByName = new Map();
    upstreamEdgesByName = new Map();

    $nodes.each(function () {
      const name = normalizeEndpoint(readTitle(this));
      this.setAttribute("data-name", name);
      this.setAttribute("pointer-events", "visible");
      nodesByName[name] = this;
      downstreamByName.set(name, new Set());
      upstreamByName.set(name, new Set());
      downstreamEdgesByName.set(name, []);
      upstreamEdgesByName.set(name, []);
    });

    $edges.each(function () {
      const name = readTitle(this);
      this.setAttribute("data-name", name);
      addToNamedArray(edgesByName, name, this);

      const parsed = parseEdgeName(name);
      if (parsed) {
        this.setAttribute("data-source", parsed.source);
        this.setAttribute("data-target", parsed.target);
        addToMapSet(downstreamByName, parsed.source, parsed.target);
        addToMapSet(upstreamByName, parsed.target, parsed.source);
        if (!downstreamEdgesByName.has(parsed.source)) {
          downstreamEdgesByName.set(parsed.source, []);
        }
        if (!upstreamEdgesByName.has(parsed.target)) {
          upstreamEdgesByName.set(parsed.target, []);
        }
        downstreamEdgesByName.get(parsed.source).push(this);
        upstreamEdgesByName.get(parsed.target).push(this);
      }
    });

    $clusters.each(function () {
      const name = readTitle(this);
      this.setAttribute("data-name", name);
      clustersByName[name] = this;
    });
  }

  function setupZoom() {
    const svg = getMainSvg();
    const graph = getMainGraphGroup();
    if (!svg || !graph) {
      zoomBehavior = undefined;
      zoomSelection = undefined;
      originalTransform = d3.zoomIdentity;
      return;
    }

    const existingLayer = svg.querySelector(":scope > g.graphviz-zoom-layer");
    if (existingLayer) {
      zoomLayer = existingLayer;
    } else {
      zoomLayer = document.createElementNS("http://www.w3.org/2000/svg", "g");
      zoomLayer.setAttribute("class", "graphviz-zoom-layer");
      svg.insertBefore(zoomLayer, graph);
      zoomLayer.appendChild(graph);
    }

    originalTransform = d3.zoomIdentity;
    zoomSelection = d3.select(svg);
    zoomBehavior = d3.zoom()
      .scaleExtent([0, Infinity])
      .on("zoom.graphvizCore", function (event) {
        d3.select(zoomLayer).attr("transform", event.transform);
        if (typeof scheduleMinimapViewportUpdate === "function") {
          scheduleMinimapViewportUpdate();
        }
      });

    zoomSelection.call(zoomBehavior);
    zoomSelection.call(zoomBehavior.transform, originalTransform);
  }

  function resetZoom() {
    if (zoomSelection && zoomBehavior) {
      zoomSelection.call(zoomBehavior.transform, originalTransform);
    }
  }

  function highlight($elements) {
    const $everything = $nodes.add($edges).add($clusters);
    $everything.removeClass("graphviz-selected graphviz-dimmed");

    if ($elements && $elements.length > 0) {
      $everything.not($elements).addClass("graphviz-dimmed");
      $elements.addClass("graphviz-selected");
    }
  }

  function linkedTo(node, includeEdges) {
    return collectLinked(getElementName(node), "upstream", includeEdges, new Set());
  }

  function linkedFrom(node, includeEdges) {
    return collectLinked(getElementName(node), "downstream", includeEdges, new Set());
  }

  function diagnostics() {
    const svg = getMainSvg();
    const graph = getMainGraphGroup();
    const zoom = getZoomLayer();

    return {
      hasContainer: !!container,
      containerChildren: container ? container.children.length : 0,
      containerHtmlLength: container ? container.innerHTML.length : 0,
      hasSvg: !!svg,
      svgChildren: svg ? svg.children.length : 0,
      hasGraph: !!graph,
      hasZoomLayer: !!zoom,
      hasZoomBehavior: !!zoomBehavior,
      hasZoomSelection: !!zoomSelection,
      nodes: $nodes.length,
      edges: $edges.length,
      clusters: $clusters.length,
    };
  }

  return {
    renderSvg(svg) {
      if (!container) {
        return diagnostics();
      }

      container.innerHTML = svg;
      indexSvg();
      setupZoom();
      return diagnostics();
    },
    resetZoom,
    getMainSvg,
    getMainGraphGroup,
    getZoomLayer,
    getOriginalZoomTransform() {
      return originalTransform;
    },
    zoomBehavior() {
      return zoomBehavior;
    },
    zoomSelection() {
      return zoomSelection;
    },
    on(eventName, listener) {
      if (zoomBehavior) {
        zoomBehavior.on(eventName, listener);
      }
    },
    nodes() {
      return $nodes;
    },
    edges() {
      return $edges;
    },
    clusters() {
      return $clusters;
    },
    nodesByName() {
      return nodesByName;
    },
    edgesByName() {
      return edgesByName;
    },
    clustersByName() {
      return clustersByName;
    },
    linkedTo,
    linkedFrom,
    highlight,
    diagnostics,
  };
}
