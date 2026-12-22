// Generado por scripts/build-schema.js. Editar schema.json.
window.NexoSchema = {
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "Modelo Nexo Estructural 0.2 a 0.8",
  "description": "Contrato de versiones del modelo. Referencias cruzadas, acciones y criterios físicos se verifican además en assertModel y loading.validate.",
  "type": "object",
  "required": [
    "format",
    "version",
    "project",
    "metadata",
    "nodes",
    "elements",
    "materials",
    "sections",
    "levels",
    "grids",
    "loadPatterns",
    "loads",
    "combinations",
    "analysis"
  ],
  "properties": {
    "format": {
      "const": "nexo-structural"
    },
    "rcBeams": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "fy",
        "fu",
        "Es",
        "cover",
        "top",
        "bottom",
        "tie",
        "exposure"
      ],
      "properties": {
        "fy": {
          "type": "number",
          "minimum": 1,
          "maximum": 420
        },
        "fu": {
          "type": "number",
          "minimum": 1
        },
        "Es": {
          "type": "number",
          "minimum": 1
        },
        "cover": {
          "type": "number",
          "minimum": 1
        },
        "manualMin": {
          "type": "number",
          "minimum": 1
        },
        "top": {
          "type": "number",
          "minimum": 8,
          "maximum": 36
        },
        "bottom": {
          "type": "number",
          "minimum": 8,
          "maximum": 36
        },
        "tie": {
          "type": "number",
          "minimum": 10,
          "maximum": 16
        },
        "exposure": {
          "enum": [
            "interior",
            "weather",
            "ground",
            "manual"
          ]
        }
      }
    },
    "basePlates": {
      "type": "array",
      "minItems": 1,
      "items": {
        "type": "object",
        "required": [
          "member",
          "pedestalWidth",
          "pedestalDepth",
          "pedestalHeight"
        ],
        "additionalProperties": false,
        "properties": {
          "member": {
            "type": "string",
            "minLength": 1
          },
          "family": {
            "enum": [
              "BP1",
              "BP4R",
              "BP8R"
            ]
          },
          "baseSeries": {
            "enum": [
              "C",
              "D",
              "E",
              "M",
              "L"
            ]
          },
          "plateThickness_mm": {
            "type": "number",
            "minimum": 12,
            "maximum": 100
          },
          "fillet_mm": {
            "type": "number",
            "minimum": 3,
            "maximum": 14
          },
          "projection_mm": {
            "type": "number",
            "minimum": 100,
            "maximum": 200
          },
          "requiredBaseActions": {
            "type": "array",
            "minItems": 1,
            "maxItems": 100,
            "items": {
              "type": "object",
              "additionalProperties": false,
              "required": [
                "id",
                "source",
                "values"
              ],
              "properties": {
                "id": {
                  "type": "string",
                  "pattern": "^[A-Za-z0-9_-]+$",
                  "maxLength": 60
                },
                "source": {
                  "type": "string",
                  "pattern": "\\S",
                  "maxLength": 250
                },
                "values": {
                  "type": "array",
                  "minItems": 6,
                  "maxItems": 6,
                  "items": {
                    "type": "number"
                  }
                }
              }
            }
          },
          "castInHead": {
            "type": "object",
            "required": [
              "diameter_mm",
              "thickness_mm",
              "cover_mm",
              "torqued",
              "source"
            ],
            "additionalProperties": false,
            "properties": {
              "diameter_mm": {
                "type": "number",
                "exclusiveMinimum": 0,
                "maximum": 250
              },
              "thickness_mm": {
                "type": "number",
                "exclusiveMinimum": 0,
                "maximum": 150
              },
              "cover_mm": {
                "type": "number",
                "minimum": 40,
                "maximum": 300
              },
              "torqued": {
                "type": "boolean"
              },
              "rodTolerance_mm": {
                "type": "number",
                "exclusiveMinimum": 0,
                "maximum": 50
              },
              "cageTolerance_mm": {
                "type": "number",
                "exclusiveMinimum": 0,
                "maximum": 50
              },
              "source": {
                "type": "string",
                "pattern": "\\S"
              }
            }
          },
          "pedestalWidth": {
            "type": "number",
            "minimum": 0.2,
            "maximum": 10
          },
          "pedestalDepth": {
            "type": "number",
            "minimum": 0.2,
            "maximum": 10
          },
          "pedestalHeight": {
            "type": "number",
            "minimum": 0.25,
            "maximum": 10
          },
          "concreteAnchorage": {
            "type": "object",
            "required": [
              "anchorTension",
              "anchorShear",
              "groupTension",
              "groupShear",
              "source"
            ],
            "additionalProperties": false,
            "properties": {
              "anchorTension": {
                "type": "number",
                "exclusiveMinimum": 0
              },
              "anchorShear": {
                "type": "number",
                "exclusiveMinimum": 0
              },
              "groupTension": {
                "type": "number",
                "exclusiveMinimum": 0
              },
              "groupShear": {
                "type": "number",
                "exclusiveMinimum": 0
              },
              "source": {
                "type": "string",
                "pattern": "\\S"
              }
            }
          }
        }
      }
    },
    "version": {
      "enum": [
        "0.2",
        "0.3",
        "0.4",
        "0.5",
        "0.6",
        "0.7",
        "0.8"
      ]
    },
    "project": {
      "type": "object",
      "required": [
        "name",
        "country",
        "units",
        "code"
      ],
      "properties": {
        "name": {
          "$ref": "#/$defs/id"
        },
        "country": {
          "const": "EC"
        },
        "units": {
          "type": "object",
          "required": [
            "length",
            "force",
            "stress"
          ],
          "properties": {
            "length": {
              "const": "m"
            },
            "force": {
              "const": "kN"
            },
            "stress": {
              "const": "MPa"
            }
          }
        },
        "code": {
          "type": "object",
          "required": [
            "family"
          ],
          "properties": {
            "family": {
              "const": "NEC"
            },
            "edition": {
              "type": [
                "string",
                "null"
              ]
            }
          }
        },
        "dynamicSetup": {
          "type": "object",
          "required": [
            "modes",
            "spectrum"
          ],
          "properties": {
            "modes": {
              "type": "integer",
              "minimum": 1,
              "maximum": 200
            },
            "necDesign": {
              "type": "object",
              "required": [
                "occupancy",
                "regularity",
                "dead",
                "live",
                "r",
                "phiP",
                "phiE",
                "taX",
                "taY"
              ],
              "properties": {
                "occupancy": {
                  "enum": [
                    "general",
                    "storage"
                  ]
                },
                "regularity": {
                  "enum": [
                    "regular",
                    "irregular"
                  ]
                },
                "dead": {
                  "type": "array",
                  "items": {
                    "type": "string"
                  }
                },
                "live": {
                  "type": "array",
                  "items": {
                    "type": "string"
                  }
                },
                "r": {
                  "type": "number",
                  "minimum": 1
                },
                "pDeltaLive": {
                  "type": "array",
                  "items": {
                    "type": "string"
                  }
                },
                "applyAx": {
                  "type": "boolean"
                },
                "cracked": {
                  "type": "boolean"
                },
                "driftClass": {
                  "enum": [
                    null,
                    "framed",
                    "masonry"
                  ]
                },
                "phiP": {
                  "type": "number",
                  "exclusiveMinimum": 0,
                  "maximum": 1
                },
                "phiE": {
                  "type": "number",
                  "exclusiveMinimum": 0,
                  "maximum": 1
                },
                "taX": {
                  "type": "number",
                  "exclusiveMinimum": 0
                },
                "taY": {
                  "type": "number",
                  "exclusiveMinimum": 0
                }
              }
            },
            "spectrum": {
              "type": "object",
              "required": [
                "family"
              ],
              "properties": {
                "family": {
                  "enum": [
                    "NEC",
                    "international"
                  ]
                }
              }
            }
          }
        },
        "site": {
          "type": "object",
          "properties": {
            "city": {
              "type": [
                "string",
                "null"
              ]
            },
            "seismic": {
              "type": "object",
              "required": [
                "edition",
                "province",
                "method",
                "zone",
                "z",
                "category",
                "reference"
              ],
              "properties": {
                "edition": {
                  "const": "NEC-SE-DS 2015"
                },
                "province": {
                  "type": "string"
                },
                "method": {
                  "enum": [
                    "table",
                    "manual"
                  ]
                },
                "zone": {
                  "type": "integer",
                  "minimum": 1,
                  "maximum": 6
                },
                "z": {
                  "type": "number",
                  "minimum": 0.15
                },
                "category": {
                  "enum": [
                    "ordinary",
                    "special",
                    "essential"
                  ]
                },
                "manualImportance": {
                  "type": "number",
                  "exclusiveMinimum": 0
                },
                "reference": {
                  "type": "string",
                  "minLength": 1
                },
                "analysis": {
                  "type": "object",
                  "required": [
                    "occupancy",
                    "modes"
                  ],
                  "properties": {
                    "occupancy": {
                      "enum": [
                        "general",
                        "storage"
                      ]
                    },
                    "livePercent": {
                      "type": "number",
                      "minimum": 0,
                      "maximum": 100
                    },
                    "driftPct": {
                      "type": "number",
                      "exclusiveMinimum": 0,
                      "maximum": 100
                    },
                    "timeX": {
                      "type": "number",
                      "exclusiveMinimum": 0
                    },
                    "timeY": {
                      "type": "number",
                      "exclusiveMinimum": 0
                    },
                    "modes": {
                      "type": "integer",
                      "minimum": 1,
                      "maximum": 200
                    },
                    "floorMechanics": {
                      "type": "array",
                      "minItems": 1,
                      "items": {
                        "type": "object",
                        "required": [
                          "section",
                          "bar",
                          "tie",
                          "spacing",
                          "cover",
                          "fy"
                        ]
                      }
                    },
                    "floorChecks": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "required": [
                          "id",
                          "values"
                        ],
                        "properties": {
                          "id": {
                            "type": "string"
                          },
                          "values": {
                            "type": "array",
                            "minItems": 3,
                            "maxItems": 3,
                            "items": {
                              "type": [
                                "number",
                                "null"
                              ],
                              "exclusiveMinimum": 0
                            }
                          }
                        }
                      }
                    },
                    "autoRegularity": {
                      "enum": [
                        "roof",
                        "floor"
                      ]
                    },
                    "driftMaterial": {
                      "enum": [
                        "frame",
                        "masonry"
                      ]
                    },
                    "periodSystems": {
                      "type": "array",
                      "minItems": 2,
                      "maxItems": 2,
                      "items": {
                        "enum": [
                          "steelFrame",
                          "steelBraced",
                          "rcFrame",
                          "walls"
                        ]
                      }
                    }
                  }
                },
                "structure": {
                  "type": "object",
                  "required": [
                    "system",
                    "regularity",
                    "r",
                    "phiP",
                    "phiE"
                  ],
                  "properties": {
                    "system": {
                      "type": "string",
                      "minLength": 1
                    },
                    "regularity": {
                      "enum": [
                        "regular",
                        "irregular"
                      ]
                    },
                    "r": {
                      "type": "number",
                      "minimum": 1
                    },
                    "phiP": {
                      "type": "number",
                      "exclusiveMinimum": 0,
                      "maximum": 1
                    },
                    "phiE": {
                      "type": "number",
                      "exclusiveMinimum": 0,
                      "maximum": 1
                    }
                  }
                }
              }
            },
            "soilProfile": {
              "type": [
                "string",
                "null"
              ]
            }
          }
        },
        "provenance": {
          "$ref": "#/$defs/provenance"
        }
      }
    },
    "metadata": {
      "type": "object",
      "required": [
        "revision",
        "createdAt",
        "updatedAt",
        "resultsValid"
      ],
      "properties": {
        "revision": {
          "type": "integer",
          "minimum": 0
        },
        "createdAt": {
          "type": "string",
          "format": "date-time"
        },
        "updatedAt": {
          "type": "string",
          "format": "date-time"
        },
        "resultsValid": {
          "type": "boolean"
        }
      }
    },
    "nodes": {
      "type": "array",
      "minItems": 2,
      "maxItems": 20000,
      "items": {
        "type": "object",
        "required": [
          "id",
          "x",
          "y",
          "z",
          "support"
        ],
        "properties": {
          "id": {
            "$ref": "#/$defs/id"
          },
          "x": {
            "$ref": "#/$defs/coordinate"
          },
          "y": {
            "$ref": "#/$defs/coordinate"
          },
          "z": {
            "$ref": "#/$defs/coordinate"
          },
          "support": {
            "enum": [
              "fixed",
              "pinned",
              "free",
              "custom"
            ]
          },
          "restraints": {
            "type": "array",
            "minItems": 6,
            "maxItems": 6,
            "items": {
              "type": "boolean"
            }
          },
          "springs": {
            "type": "array",
            "minItems": 6,
            "maxItems": 6,
            "items": {
              "type": "number",
              "minimum": 0
            }
          },
          "provenance": {
            "$ref": "#/$defs/provenance"
          }
        }
      }
    },
    "elements": {
      "type": "array",
      "minItems": 1,
      "maxItems": 30000,
      "items": {
        "type": "object",
        "required": [
          "id",
          "type",
          "start",
          "end",
          "section"
        ],
        "properties": {
          "id": {
            "$ref": "#/$defs/id"
          },
          "type": {
            "enum": [
              "column",
              "beam",
              "brace"
            ]
          },
          "start": {
            "$ref": "#/$defs/id"
          },
          "end": {
            "$ref": "#/$defs/id"
          },
          "section": {
            "$ref": "#/$defs/id"
          },
          "provenance": {
            "$ref": "#/$defs/provenance"
          },
          "releases": {
            "type": "object",
            "required": [
              "i",
              "j"
            ],
            "properties": {
              "i": {
                "type": "object",
                "required": [
                  "m2",
                  "m3"
                ],
                "properties": {
                  "m2": {
                    "type": "boolean"
                  },
                  "m3": {
                    "type": "boolean"
                  }
                },
                "additionalProperties": false
              },
              "j": {
                "type": "object",
                "required": [
                  "m2",
                  "m3"
                ],
                "properties": {
                  "m2": {
                    "type": "boolean"
                  },
                  "m3": {
                    "type": "boolean"
                  }
                },
                "additionalProperties": false
              }
            },
            "additionalProperties": false
          },
          "modifiers": {
            "type": "object",
            "required": [
              "area",
              "shear2",
              "shear3",
              "torsion",
              "i2",
              "i3",
              "source"
            ],
            "properties": {
              "area": {
                "type": "number",
                "exclusiveMinimum": 0,
                "maximum": 1
              },
              "shear2": {
                "type": "number",
                "exclusiveMinimum": 0,
                "maximum": 1
              },
              "shear3": {
                "type": "number",
                "exclusiveMinimum": 0,
                "maximum": 1
              },
              "torsion": {
                "type": "number",
                "exclusiveMinimum": 0,
                "maximum": 1
              },
              "i2": {
                "type": "number",
                "exclusiveMinimum": 0,
                "maximum": 1
              },
              "i3": {
                "type": "number",
                "exclusiveMinimum": 0,
                "maximum": 1
              },
              "source": {
                "type": "string",
                "minLength": 1,
                "pattern": "\\S"
              }
            },
            "additionalProperties": false
          },
          "placement": {
            "type": "object",
            "required": [
              "version",
              "point",
              "angle",
              "offsetI",
              "offsetJ",
              "source"
            ],
            "additionalProperties": false,
            "properties": {
              "version": {
                "const": "0.1"
              },
              "point": {
                "enum": [
                  "top_left",
                  "top",
                  "top_right",
                  "left",
                  "center",
                  "right",
                  "bottom_left",
                  "bottom",
                  "bottom_right"
                ]
              },
              "angle": {
                "type": "number",
                "minimum": -360,
                "maximum": 360
              },
              "offsetI": {
                "type": "array",
                "minItems": 2,
                "maxItems": 2,
                "items": {
                  "type": "number",
                  "minimum": -10,
                  "maximum": 10
                }
              },
              "offsetJ": {
                "type": "array",
                "minItems": 2,
                "maxItems": 2,
                "items": {
                  "type": "number",
                  "minimum": -10,
                  "maximum": 10
                }
              },
              "source": {
                "type": "string",
                "pattern": "\\S"
              }
            }
          }
        }
      }
    },
    "materials": {
      "type": "array",
      "items": {
        "type": "object",
        "required": [
          "id",
          "type",
          "E"
        ],
        "properties": {
          "id": {
            "$ref": "#/$defs/id"
          },
          "type": {
            "enum": [
              "steel",
              "concrete",
              "etabs_no_design"
            ]
          },
          "E": {
            "$ref": "#/$defs/positive"
          },
          "poisson": {
            "type": "number"
          },
          "thermal": {
            "type": "number"
          },
          "fu": {
            "$ref": "#/$defs/positive"
          },
          "fy": {
            "$ref": "#/$defs/positive"
          },
          "fc": {
            "$ref": "#/$defs/positive"
          },
          "provenance": {
            "$ref": "#/$defs/provenance"
          }
        },
        "allOf": [
          {
            "if": {
              "properties": {
                "type": {
                  "const": "steel"
                }
              }
            },
            "then": {
              "required": [
                "fy"
              ]
            }
          },
          {
            "if": {
              "properties": {
                "type": {
                  "const": "concrete"
                }
              }
            },
            "then": {
              "required": [
                "fc"
              ]
            }
          }
        ]
      }
    },
    "sections": {
      "type": "array",
      "items": {
        "type": "object",
        "required": [
          "id",
          "material",
          "shape",
          "depth",
          "width"
        ],
        "properties": {
          "id": {
            "$ref": "#/$defs/id"
          },
          "material": {
            "$ref": "#/$defs/id"
          },
          "shape": {
            "enum": [
              "I",
              "ROUND",
              "CHS",
              "U",
              "L",
              "C",
              "Z",
              "BUILT_I",
              "RHS",
              "RECT",
              "CONCRETE_T",
              "ETABS_GENERAL",
              "ETABS_SD"
            ]
          },
          "depth": {
            "type": [
              "number",
              "null"
            ],
            "exclusiveMinimum": 0,
            "maximum": 20
          },
          "width": {
            "type": [
              "number",
              "null"
            ],
            "exclusiveMinimum": 0,
            "maximum": 20
          },
          "webThickness": {
            "$ref": "#/$defs/positive"
          },
          "flangeThickness": {
            "$ref": "#/$defs/positive"
          },
          "thickness": {
            "$ref": "#/$defs/positive"
          },
          "radius": {
            "$ref": "#/$defs/positive"
          },
          "lip": {
            "$ref": "#/$defs/positive"
          },
          "bottomWidth": {
            "$ref": "#/$defs/positive"
          },
          "bottomThickness": {
            "$ref": "#/$defs/positive"
          },
          "webWidthAtFlange": {
            "$ref": "#/$defs/positive"
          },
          "webWidthAtTip": {
            "$ref": "#/$defs/positive"
          },
          "mirrorAbout3": {
            "type": "boolean"
          },
          "provenance": {
            "$ref": "#/$defs/provenance"
          }
        },
        "allOf": [
          {
            "if": {
              "properties": {
                "shape": {
                  "const": "CHS"
                }
              }
            },
            "then": {
              "required": [
                "thickness"
              ]
            }
          },
          {
            "if": {
              "properties": {
                "shape": {
                  "const": "U"
                }
              }
            },
            "then": {
              "required": [
                "webThickness",
                "flangeThickness"
              ]
            }
          },
          {
            "if": {
              "properties": {
                "shape": {
                  "const": "L"
                }
              }
            },
            "then": {
              "required": [
                "webThickness",
                "flangeThickness"
              ]
            }
          },
          {
            "if": {
              "properties": {
                "shape": {
                  "const": "C"
                }
              }
            },
            "then": {
              "required": [
                "thickness",
                "radius",
                "lip"
              ]
            }
          },
          {
            "if": {
              "properties": {
                "shape": {
                  "const": "Z"
                }
              }
            },
            "then": {
              "required": [
                "thickness",
                "radius",
                "lip"
              ]
            }
          },
          {
            "if": {
              "properties": {
                "shape": {
                  "const": "BUILT_I"
                }
              }
            },
            "then": {
              "required": [
                "webThickness",
                "flangeThickness",
                "bottomWidth",
                "bottomThickness"
              ]
            }
          },
          {
            "if": {
              "properties": {
                "shape": {
                  "const": "I"
                }
              }
            },
            "then": {
              "required": [
                "webThickness",
                "flangeThickness"
              ]
            }
          },
          {
            "if": {
              "properties": {
                "shape": {
                  "const": "RHS"
                }
              }
            },
            "then": {
              "required": [
                "thickness"
              ]
            }
          },
          {
            "if": {
              "properties": {
                "shape": {
                  "const": "CONCRETE_T"
                }
              }
            },
            "then": {
              "required": [
                "flangeThickness",
                "webWidthAtFlange",
                "webWidthAtTip",
                "mirrorAbout3"
              ]
            }
          }
        ]
      }
    },
    "levels": {
      "type": "array",
      "items": {
        "type": "object",
        "required": [
          "id",
          "name",
          "z"
        ],
        "properties": {
          "id": {
            "$ref": "#/$defs/id"
          },
          "name": {
            "$ref": "#/$defs/id"
          },
          "z": {
            "$ref": "#/$defs/coordinate"
          },
          "provenance": {
            "$ref": "#/$defs/provenance"
          }
        }
      }
    },
    "grids": {
      "type": "array",
      "items": {
        "type": "object",
        "required": [
          "id",
          "name",
          "axis",
          "position"
        ],
        "properties": {
          "id": {
            "$ref": "#/$defs/id"
          },
          "name": {
            "$ref": "#/$defs/id"
          },
          "axis": {
            "enum": [
              "x",
              "y"
            ]
          },
          "position": {
            "$ref": "#/$defs/coordinate"
          },
          "provenance": {
            "$ref": "#/$defs/provenance"
          }
        }
      }
    },
    "loadPatterns": {
      "type": "array",
      "items": {
        "type": "object",
        "required": [
          "id"
        ],
        "properties": {
          "id": {
            "$ref": "#/$defs/id"
          }
        }
      }
    },
    "loads": {
      "type": "array"
    },
    "combinations": {
      "type": "array"
    },
    "analysis": {
      "type": "object",
      "required": [
        "requested"
      ],
      "properties": {
        "requested": {
          "type": "array"
        }
      }
    },
    "loadSetup": {
      "type": "object",
      "required": [
        "version",
        "patterns",
        "loads",
        "cases",
        "combinations",
        "spectra",
        "densities",
        "selfWeight",
        "mass",
        "reference"
      ],
      "properties": {
        "version": {
          "enum": [
            "0.1",
            "0.2",
            "0.3",
            "0.4",
            "0.5"
          ]
        },
        "patterns": {
          "type": "array"
        },
        "loads": {
          "type": "array"
        },
        "cases": {
          "type": "array"
        },
        "combinations": {
          "type": "array"
        },
        "spectra": {
          "type": "array"
        },
        "densities": {
          "type": "array"
        },
        "selfWeight": {
          "enum": [
            "pending",
            "disabled",
            "from_materials"
          ]
        },
        "mass": {
          "type": "object"
        },
        "reference": {
          "type": "string"
        },
        "windSite": {
          "type": "object",
          "required": [
            "location",
            "speed",
            "density",
            "exposure",
            "source",
            "enclosure"
          ],
          "properties": {
            "location": {
              "type": "string",
              "minLength": 1
            },
            "speed": {
              "type": "number",
              "minimum": 21
            },
            "density": {
              "type": "number",
              "exclusiveMinimum": 0
            },
            "exposure": {
              "enum": [
                "A",
                "B",
                "C"
              ]
            },
            "source": {
              "type": "string",
              "minLength": 1
            },
            "enclosure": {
              "type": "string",
              "minLength": 1
            }
          },
          "additionalProperties": false
        },
        "windPanels": {
          "type": "array",
          "maxItems": 200,
          "items": {
            "type": "object",
            "required": [
              "id",
              "pattern",
              "source"
            ],
            "oneOf": [
              {
                "required": [
                  "pressure"
                ]
              },
              {
                "required": [
                  "nec"
                ]
              }
            ],
            "allOf": [
              {
                "oneOf": [
                  {
                    "required": [
                      "edgeA",
                      "edgeB"
                    ]
                  },
                  {
                    "required": [
                      "geometry"
                    ]
                  }
                ]
              }
            ],
            "properties": {
              "id": {
                "type": "string",
                "minLength": 1
              },
              "pattern": {
                "type": "string",
                "minLength": 1
              },
              "edgeA": {
                "type": "string",
                "minLength": 1
              },
              "edgeB": {
                "type": "string",
                "minLength": 1
              },
              "geometry": {
                "type": "object",
                "required": [
                  "shape",
                  "vertices",
                  "receivers"
                ],
                "properties": {
                  "shape": {
                    "enum": [
                      "triangle",
                      "rectangle"
                    ]
                  },
                  "vertices": {
                    "type": "array",
                    "minItems": 3,
                    "maxItems": 4,
                    "items": {
                      "type": "string",
                      "minLength": 1
                    }
                  },
                  "receivers": {
                    "type": "array",
                    "minItems": 2,
                    "maxItems": 60,
                    "items": {
                      "type": "string",
                      "minLength": 1
                    }
                  }
                },
                "additionalProperties": false
              },
              "pressure": {
                "type": "number",
                "not": {
                  "const": 0
                }
              },
              "nec": {
                "type": "object",
                "required": [
                  "name",
                  "height",
                  "ce",
                  "cf",
                  "interiorPressure",
                  "outward"
                ],
                "properties": {
                  "name": {
                    "type": "string",
                    "minLength": 1
                  },
                  "height": {
                    "type": "number",
                    "minimum": 5,
                    "maximum": 150
                  },
                  "ce": {
                    "type": "number",
                    "exclusiveMinimum": 0
                  },
                  "cf": {
                    "type": "number"
                  },
                  "interiorPressure": {
                    "type": "number"
                  },
                  "outward": {
                    "enum": [
                      -1,
                      1
                    ]
                  }
                },
                "additionalProperties": false
              },
              "source": {
                "type": "string",
                "minLength": 1
              }
            },
            "additionalProperties": false
          }
        },
        "driftChecks": {
          "type": "array"
        }
      }
    },
    "floorSystem": {
      "type": "object",
      "required": [
        "version",
        "sections",
        "panels",
        "diaphragms",
        "source"
      ],
      "properties": {
        "meshSize": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "version": {
          "const": "0.1"
        },
        "sections": {
          "type": "array",
          "minItems": 1,
          "maxItems": 200
        },
        "panels": {
          "type": "array",
          "minItems": 1,
          "maxItems": 1000
        },
        "diaphragms": {
          "type": "array",
          "minItems": 0,
          "maxItems": 200
        },
        "source": {
          "type": "string",
          "minLength": 1
        }
      },
      "additionalProperties": false
    }
  },
  "$defs": {
    "id": {
      "type": "string",
      "minLength": 1,
      "pattern": "\\S"
    },
    "coordinate": {
      "type": "number",
      "minimum": -1000000,
      "maximum": 1000000
    },
    "positive": {
      "type": "number",
      "exclusiveMinimum": 0
    },
    "dimension": {
      "type": "number",
      "exclusiveMinimum": 0,
      "maximum": 20
    },
    "provenance": {
      "type": "object",
      "required": [
        "author",
        "reference",
        "assumptions",
        "status"
      ],
      "properties": {
        "author": {
          "type": "string"
        },
        "reference": {
          "type": "string"
        },
        "assumptions": {
          "type": "string"
        },
        "status": {
          "enum": [
            "pending",
            "provided",
            "assumed",
            "reviewed"
          ]
        }
      },
      "allOf": [
        {
          "if": {
            "properties": {
              "status": {
                "const": "reviewed"
              }
            }
          },
          "then": {
            "properties": {
              "author": {
                "$ref": "#/$defs/id"
              }
            }
          }
        }
      ]
    }
  },
  "allOf": [
    {
      "if": {
        "properties": {
          "version": {
            "enum": [
              "0.3",
              "0.4",
              "0.5",
              "0.6"
            ]
          }
        }
      },
      "then": {
        "required": [
          "loadSetup"
        ]
      }
    },
    {
      "if": {
        "required": [
          "loadSetup"
        ]
      },
      "then": {
        "properties": {
          "version": {
            "enum": [
              "0.3",
              "0.4",
              "0.5",
              "0.6",
              "0.7",
              "0.8"
            ]
          }
        }
      }
    },
    {
      "if": {
        "properties": {
          "version": {
            "enum": [
              "0.2",
              "0.3"
            ]
          }
        }
      },
      "then": {
        "properties": {
          "elements": {
            "items": {
              "properties": {
                "releases": false
              }
            }
          }
        }
      }
    },
    {
      "if": {
        "properties": {
          "version": {
            "enum": [
              "0.5",
              "0.6",
              "0.7",
              "0.8"
            ]
          }
        }
      },
      "then": {
        "properties": {
          "loadSetup": {
            "properties": {
              "version": {
                "enum": [
                  "0.2",
                  "0.3",
                  "0.4",
                  "0.5"
                ]
              }
            }
          }
        }
      }
    },
    {
      "if": {
        "properties": {
          "version": {
            "enum": [
              "0.2",
              "0.3",
              "0.4"
            ]
          }
        }
      },
      "then": {
        "properties": {
          "loadSetup": {
            "properties": {
              "version": {
                "const": "0.1"
              }
            }
          }
        }
      }
    },
    {
      "if": {
        "properties": {
          "version": {
            "enum": [
              "0.2",
              "0.3",
              "0.4",
              "0.5"
            ]
          }
        }
      },
      "then": {
        "properties": {
          "elements": {
            "items": {
              "properties": {
                "modifiers": false
              }
            }
          }
        }
      }
    },
    {
      "if": {
        "properties": {
          "version": {
            "enum": [
              "0.2",
              "0.3",
              "0.4",
              "0.5",
              "0.6"
            ]
          }
        }
      },
      "then": {
        "properties": {
          "floorSystem": false
        }
      }
    },
    {
      "if": {
        "properties": {
          "version": {
            "enum": [
              "0.2",
              "0.3",
              "0.4",
              "0.5",
              "0.6",
              "0.7"
            ]
          }
        }
      },
      "then": {
        "properties": {
          "elements": {
            "items": {
              "properties": {
                "placement": false
              }
            }
          }
        }
      }
    }
  ]
};
