// 자동 생성 — 손으로 고치지 말 것 (tools/gen-blocks.mjs, 원본: ev3-blocks-registry.json)
// LEGO 한국어 문구는 들어 있지 않음. 화면 글은 ko.ts.
/* eslint-disable */
import type { StdBlockDef, StdGroupDef } from './types';

export const STD_GROUPS: StdGroupDef[] = [
 {
  "group": "MediumMotor",
  "family": "Action"
 },
 {
  "group": "Motor",
  "family": "Action"
 },
 {
  "group": "Move",
  "family": "Action"
 },
 {
  "group": "MoveTank",
  "family": "Action"
 },
 {
  "group": "Display",
  "family": "Action"
 },
 {
  "group": "Sound",
  "family": "Action"
 },
 {
  "group": "LED",
  "family": "Action"
 },
 {
  "group": "Variable",
  "family": "DataOperations"
 },
 {
  "group": "Constant",
  "family": "DataOperations"
 },
 {
  "group": "ArrayOperations",
  "family": "DataOperations"
 },
 {
  "group": "BooleanOperations",
  "family": "DataOperations"
 },
 {
  "group": "Math",
  "family": "DataOperations"
 },
 {
  "group": "Round",
  "family": "DataOperations"
 },
 {
  "group": "Compare",
  "family": "DataOperations"
 },
 {
  "group": "Range",
  "family": "DataOperations"
 },
 {
  "group": "Text",
  "family": "DataOperations"
 },
 {
  "group": "Random",
  "family": "DataOperations"
 },
 {
  "group": "StartBlock",
  "family": "FlowControl"
 },
 {
  "group": "Wait",
  "family": "FlowControl"
 },
 {
  "group": "LoopCondition",
  "family": "FlowControl"
 },
 {
  "group": "CaseSelector",
  "family": "FlowControl"
 },
 {
  "group": "SwitchNonTabbed",
  "family": "FlowControl"
 },
 {
  "group": "Interrupt",
  "family": "FlowControl"
 },
 {
  "group": "LoopIndex",
  "family": "FlowControl"
 },
 {
  "group": "BrickButton",
  "family": "Sensor"
 },
 {
  "group": "ColorSensor",
  "family": "Sensor"
 },
 {
  "group": "Gyro",
  "family": "Sensor"
 },
 {
  "group": "InfraredSensor",
  "family": "Sensor"
 },
 {
  "group": "RotationSensor",
  "family": "Sensor"
 },
 {
  "group": "TemperatureSensor",
  "family": "Sensor"
 },
 {
  "group": "Timer",
  "family": "Sensor"
 },
 {
  "group": "TouchSensor",
  "family": "Sensor"
 },
 {
  "group": "UltrasonicSensor",
  "family": "Sensor"
 },
 {
  "group": "EnergyMeter",
  "family": "Sensor"
 },
 {
  "group": "SoundSensor",
  "family": "Sensor"
 },
 {
  "group": "FileAccess",
  "family": "Advanced"
 },
 {
  "group": "Datalogging",
  "family": "Advanced"
 },
 {
  "group": "Messaging",
  "family": "Advanced"
 },
 {
  "group": "Bluetooth",
  "family": "Advanced"
 },
 {
  "group": "KeepAlive",
  "family": "Advanced"
 },
 {
  "group": "RawSensorValue",
  "family": "Advanced"
 },
 {
  "group": "UnregulatedMotor",
  "family": "Advanced"
 },
 {
  "group": "InvertMotor",
  "family": "Advanced"
 },
 {
  "group": "StopBlock",
  "family": "Advanced"
 },
 {
  "group": "CommentBlock",
  "family": "Advanced"
 },
 {
  "group": "HWPageManualInput",
  "family": "Sensor"
 },
 {
  "group": "HWPageManualOutput",
  "family": "Sensor"
 }
];

export const STD_BLOCKS: StdBlockDef[] = [
 {
  "vix": "RotationValue.vix",
  "group": "MediumMotor",
  "family": "Action",
  "mode": "MeasureDegrees",
  "interface": "Measure",
  "hw": {
   "name": "M-MOTOR-DEG",
   "id": "0",
   "range": "-180,180",
   "unit": "deg"
  },
  "params": []
 },
 {
  "vix": "RotationValueRotations.vix",
  "group": "MediumMotor",
  "family": "Action",
  "mode": "MeasureRotation",
  "interface": "Measure",
  "hw": {
   "name": "M-MOTOR-ROT",
   "id": "1",
   "range": "-100,100",
   "unit": "rot"
  },
  "params": []
 },
 {
  "vix": "MotorSpeedSensor.vix",
  "group": "MediumMotor",
  "family": "Action",
  "mode": "MeasureCurrentSpeed",
  "interface": "Measure",
  "hw": {
   "name": "M-MOTOR-SPD",
   "id": "2",
   "range": "0,100",
   "unit": "%"
  },
  "params": []
 },
 {
  "vix": "MediumMotorStop.vix",
  "group": "MediumMotor",
  "family": "Action",
  "mode": "Stop",
  "params": [
   {
    "name": "MotorPort",
    "dir": "Input",
    "default": "1.A",
    "directive": "OneOutputPort"
   },
   {
    "name": "Brake At End",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   }
  ]
 },
 {
  "vix": "MediumMotorUnlimited.vix",
  "group": "MediumMotor",
  "family": "Action",
  "mode": "Unlimited",
  "params": [
   {
    "name": "MotorPort",
    "dir": "Input",
    "default": "1.A",
    "directive": "OneOutputPort"
   },
   {
    "name": "Speed",
    "type": "Single",
    "dir": "Input",
    "default": "50"
   }
  ]
 },
 {
  "vix": "MediumMotorTime.vix",
  "group": "MediumMotor",
  "family": "Action",
  "mode": "Time",
  "params": [
   {
    "name": "MotorPort",
    "dir": "Input",
    "default": "1.A",
    "directive": "OneOutputPort"
   },
   {
    "name": "Speed",
    "type": "Single",
    "dir": "Input",
    "default": "50"
   },
   {
    "name": "Seconds",
    "type": "Single",
    "dir": "Input",
    "default": "1",
    "min": "0"
   },
   {
    "name": "Brake At End",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   }
  ]
 },
 {
  "vix": "MediumMotorDistance.vix",
  "group": "MediumMotor",
  "family": "Action",
  "mode": "Degrees",
  "params": [
   {
    "name": "MotorPort",
    "dir": "Input",
    "default": "1.A",
    "directive": "OneOutputPort"
   },
   {
    "name": "Speed",
    "type": "Single",
    "dir": "Input",
    "default": "50"
   },
   {
    "name": "Degrees",
    "type": "Single",
    "dir": "Input",
    "default": "360"
   },
   {
    "name": "Brake At End",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   }
  ]
 },
 {
  "vix": "MediumMotorDistanceRotations.vix",
  "group": "MediumMotor",
  "family": "Action",
  "mode": "Rotations",
  "params": [
   {
    "name": "MotorPort",
    "dir": "Input",
    "default": "1.A",
    "directive": "OneOutputPort"
   },
   {
    "name": "Speed",
    "type": "Single",
    "dir": "Input",
    "default": "50"
   },
   {
    "name": "Rotations",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Brake At End",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   }
  ]
 },
 {
  "vix": "RotationValue.vix",
  "group": "Motor",
  "family": "Action",
  "mode": "MeasureDegrees",
  "interface": "Measure",
  "hw": {
   "name": "L-MOTOR-DEG",
   "id": "0",
   "range": "-180,180",
   "unit": "deg"
  },
  "params": []
 },
 {
  "vix": "RotationValueRotations.vix",
  "group": "Motor",
  "family": "Action",
  "mode": "MeasureRotation",
  "interface": "Measure",
  "hw": {
   "name": "L-MOTOR-ROT",
   "id": "1",
   "range": "-100,100",
   "unit": "rot"
  },
  "params": []
 },
 {
  "vix": "MotorSpeedSensor.vix",
  "group": "Motor",
  "family": "Action",
  "mode": "MeasureCurrentSpeed",
  "interface": "Measure",
  "hw": {
   "name": "L-MOTOR-SPD",
   "id": "2",
   "range": "0,100",
   "unit": "%"
  },
  "params": []
 },
 {
  "vix": "MotorStop.vix",
  "group": "Motor",
  "family": "Action",
  "mode": "Stop",
  "params": [
   {
    "name": "MotorPort",
    "dir": "Input",
    "default": "1.D",
    "directive": "OneOutputPort"
   },
   {
    "name": "Brake At End",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   }
  ]
 },
 {
  "vix": "MotorUnlimited.vix",
  "group": "Motor",
  "family": "Action",
  "mode": "Unlimited",
  "params": [
   {
    "name": "MotorPort",
    "dir": "Input",
    "default": "1.D",
    "directive": "OneOutputPort"
   },
   {
    "name": "Speed",
    "type": "Single",
    "dir": "Input",
    "default": "50"
   }
  ]
 },
 {
  "vix": "MotorTime.vix",
  "group": "Motor",
  "family": "Action",
  "mode": "Time",
  "params": [
   {
    "name": "MotorPort",
    "dir": "Input",
    "default": "1.D",
    "directive": "OneOutputPort"
   },
   {
    "name": "Speed",
    "type": "Single",
    "dir": "Input",
    "default": "50"
   },
   {
    "name": "Seconds",
    "type": "Single",
    "dir": "Input",
    "default": "1",
    "min": "0"
   },
   {
    "name": "Brake At End",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   }
  ]
 },
 {
  "vix": "MotorDistance.vix",
  "group": "Motor",
  "family": "Action",
  "mode": "Degrees",
  "params": [
   {
    "name": "MotorPort",
    "dir": "Input",
    "default": "1.D",
    "directive": "OneOutputPort"
   },
   {
    "name": "Speed",
    "type": "Single",
    "dir": "Input",
    "default": "50"
   },
   {
    "name": "Degrees",
    "type": "Single",
    "dir": "Input",
    "default": "360"
   },
   {
    "name": "Brake At End",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   }
  ]
 },
 {
  "vix": "MotorDistanceRotations.vix",
  "group": "Motor",
  "family": "Action",
  "mode": "Rotations",
  "params": [
   {
    "name": "MotorPort",
    "dir": "Input",
    "default": "1.D",
    "directive": "OneOutputPort"
   },
   {
    "name": "Speed",
    "type": "Single",
    "dir": "Input",
    "default": "50"
   },
   {
    "name": "Rotations",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Brake At End",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   }
  ]
 },
 {
  "vix": "MoveStop.vix",
  "group": "Move",
  "family": "Action",
  "mode": "Stop",
  "params": [
   {
    "name": "Ports",
    "dir": "Input",
    "default": "1.B+C",
    "directive": "TwoOutputPorts"
   },
   {
    "name": "Brake At End",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   }
  ]
 },
 {
  "vix": "MoveUnlimited.vix",
  "group": "Move",
  "family": "Action",
  "mode": "Unlimited",
  "params": [
   {
    "name": "Ports",
    "dir": "Input",
    "default": "1.B+C",
    "directive": "TwoOutputPorts"
   },
   {
    "name": "Steering",
    "type": "Single",
    "dir": "Input",
    "default": "0"
   },
   {
    "name": "Speed",
    "type": "Single",
    "dir": "Input",
    "default": "50"
   }
  ]
 },
 {
  "vix": "MoveTime.vix",
  "group": "Move",
  "family": "Action",
  "mode": "Time",
  "params": [
   {
    "name": "Ports",
    "dir": "Input",
    "default": "1.B+C",
    "directive": "TwoOutputPorts"
   },
   {
    "name": "Steering",
    "type": "Single",
    "dir": "Input",
    "default": "0"
   },
   {
    "name": "Speed",
    "type": "Single",
    "dir": "Input",
    "default": "50"
   },
   {
    "name": "Seconds",
    "type": "Single",
    "dir": "Input",
    "default": "1",
    "min": "0"
   },
   {
    "name": "Brake At End",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   }
  ]
 },
 {
  "vix": "MoveDistance.vix",
  "group": "Move",
  "family": "Action",
  "mode": "Degrees",
  "params": [
   {
    "name": "Ports",
    "dir": "Input",
    "default": "1.B+C",
    "directive": "TwoOutputPorts"
   },
   {
    "name": "Steering",
    "type": "Single",
    "dir": "Input",
    "default": "0"
   },
   {
    "name": "Speed",
    "type": "Single",
    "dir": "Input",
    "default": "50"
   },
   {
    "name": "Degrees",
    "type": "Single",
    "dir": "Input",
    "default": "360"
   },
   {
    "name": "Brake At End",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   }
  ]
 },
 {
  "vix": "MoveDistanceRotations.vix",
  "group": "Move",
  "family": "Action",
  "mode": "Rotations",
  "params": [
   {
    "name": "Ports",
    "dir": "Input",
    "default": "1.B+C",
    "directive": "TwoOutputPorts"
   },
   {
    "name": "Steering",
    "type": "Single",
    "dir": "Input",
    "default": "0"
   },
   {
    "name": "Speed",
    "type": "Single",
    "dir": "Input",
    "default": "50"
   },
   {
    "name": "Rotations",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Brake At End",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   }
  ]
 },
 {
  "vix": "MoveTankStop.vix",
  "group": "MoveTank",
  "family": "Action",
  "mode": "Stop",
  "params": [
   {
    "name": "Ports",
    "dir": "Input",
    "default": "1.B+C",
    "directive": "TwoOutputPorts"
   },
   {
    "name": "Brake At End",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   }
  ]
 },
 {
  "vix": "MoveTankMode.vix",
  "group": "MoveTank",
  "family": "Action",
  "mode": "Unlimited",
  "params": [
   {
    "name": "Ports",
    "dir": "Input",
    "default": "1.B+C",
    "directive": "TwoOutputPorts"
   },
   {
    "name": "Speed Left",
    "type": "Single",
    "dir": "Input",
    "default": "50"
   },
   {
    "name": "Speed Right",
    "type": "Single",
    "dir": "Input",
    "default": "50"
   }
  ]
 },
 {
  "vix": "MoveTankTime.vix",
  "group": "MoveTank",
  "family": "Action",
  "mode": "Time",
  "params": [
   {
    "name": "Ports",
    "dir": "Input",
    "default": "1.B+C",
    "directive": "TwoOutputPorts"
   },
   {
    "name": "Speed Left",
    "type": "Single",
    "dir": "Input",
    "default": "50"
   },
   {
    "name": "Speed Right",
    "type": "Single",
    "dir": "Input",
    "default": "50"
   },
   {
    "name": "Seconds",
    "type": "Single",
    "dir": "Input",
    "default": "1",
    "min": "0"
   },
   {
    "name": "Brake At End",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   }
  ]
 },
 {
  "vix": "MoveTankDistance.vix",
  "group": "MoveTank",
  "family": "Action",
  "mode": "Degrees",
  "params": [
   {
    "name": "Ports",
    "dir": "Input",
    "default": "1.B+C",
    "directive": "TwoOutputPorts"
   },
   {
    "name": "Speed Left",
    "type": "Single",
    "dir": "Input",
    "default": "50"
   },
   {
    "name": "Speed Right",
    "type": "Single",
    "dir": "Input",
    "default": "50"
   },
   {
    "name": "Degrees",
    "type": "Single",
    "dir": "Input",
    "default": "360"
   },
   {
    "name": "Brake At End",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   }
  ]
 },
 {
  "vix": "MoveTankDistanceRotations.vix",
  "group": "MoveTank",
  "family": "Action",
  "mode": "Rotations",
  "params": [
   {
    "name": "Ports",
    "dir": "Input",
    "default": "1.B+C",
    "directive": "TwoOutputPorts"
   },
   {
    "name": "Speed Left",
    "type": "Single",
    "dir": "Input",
    "default": "50"
   },
   {
    "name": "Speed Right",
    "type": "Single",
    "dir": "Input",
    "default": "50"
   },
   {
    "name": "Rotations",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Brake At End",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   }
  ]
 },
 {
  "vix": "DisplayFile.vix",
  "group": "Display",
  "family": "Action",
  "mode": "File",
  "params": [
   {
    "name": "Filename",
    "type": "String",
    "dir": "Input",
    "default": "Neutral",
    "directive": "ExternalFileImageDependency"
   },
   {
    "name": "Clear Screen",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   },
   {
    "name": "X",
    "type": "Single",
    "dir": "Input",
    "default": "0",
    "min": "-177",
    "max": "177"
   },
   {
    "name": "Y",
    "type": "Single",
    "dir": "Input",
    "default": "0",
    "min": "-127",
    "max": "127"
   }
  ]
 },
 {
  "vix": "DisplayString.vix",
  "group": "Display",
  "family": "Action",
  "mode": "String",
  "category": "Text",
  "params": [
   {
    "name": "Text",
    "type": "String",
    "dir": "Input",
    "default": "MINDSTORMS"
   },
   {
    "name": "Clear Screen",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   },
   {
    "name": "X",
    "type": "Single",
    "dir": "Input",
    "default": "0",
    "min": "-177",
    "max": "177"
   },
   {
    "name": "Y",
    "type": "Single",
    "dir": "Input",
    "default": "0",
    "min": "-127",
    "max": "127"
   },
   {
    "name": "Invert Color",
    "type": "Boolean",
    "dir": "Input",
    "default": "False"
   },
   {
    "name": "Size",
    "type": "Single",
    "dir": "Input",
    "default": "2"
   }
  ]
 },
 {
  "vix": "DisplayStringGrid.vix",
  "group": "Display",
  "family": "Action",
  "mode": "StringGrid",
  "category": "Text",
  "params": [
   {
    "name": "Text",
    "type": "String",
    "dir": "Input",
    "default": "MINDSTORMS"
   },
   {
    "name": "Clear Screen",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   },
   {
    "name": "Column",
    "type": "Single",
    "dir": "Input",
    "default": "0",
    "min": "0",
    "max": "21"
   },
   {
    "name": "Row",
    "type": "Single",
    "dir": "Input",
    "default": "0",
    "min": "0",
    "max": "12"
   },
   {
    "name": "Invert Color",
    "type": "Boolean",
    "dir": "Input",
    "default": "False"
   },
   {
    "name": "Size",
    "type": "Single",
    "dir": "Input",
    "default": "2"
   }
  ]
 },
 {
  "vix": "DisplayLine.vix",
  "group": "Display",
  "family": "Action",
  "mode": "Line",
  "category": "Shapes",
  "params": [
   {
    "name": "Clear Screen",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   },
   {
    "name": "X1",
    "type": "Single",
    "dir": "Input",
    "default": "50",
    "min": "0",
    "max": "177"
   },
   {
    "name": "Y1",
    "type": "Single",
    "dir": "Input",
    "default": "20",
    "min": "0",
    "max": "127"
   },
   {
    "name": "X2",
    "type": "Single",
    "dir": "Input",
    "default": "130",
    "min": "0",
    "max": "177"
   },
   {
    "name": "Y2",
    "type": "Single",
    "dir": "Input",
    "default": "100",
    "min": "0",
    "max": "127"
   },
   {
    "name": "Invert Color",
    "type": "Boolean",
    "dir": "Input",
    "default": "False"
   }
  ]
 },
 {
  "vix": "DisplayCircle.vix",
  "group": "Display",
  "family": "Action",
  "mode": "Circle",
  "category": "Shapes",
  "params": [
   {
    "name": "Clear Screen",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   },
   {
    "name": "X",
    "type": "Single",
    "dir": "Input",
    "default": "0",
    "min": "-177",
    "max": "177"
   },
   {
    "name": "Y",
    "type": "Single",
    "dir": "Input",
    "default": "0",
    "min": "-127",
    "max": "127"
   },
   {
    "name": "Radius",
    "type": "Single",
    "dir": "Input",
    "default": "40",
    "min": "0",
    "max": "177"
   },
   {
    "name": "Fill",
    "type": "Boolean",
    "dir": "Input",
    "default": "False"
   },
   {
    "name": "Invert Color",
    "type": "Boolean",
    "dir": "Input",
    "default": "False"
   }
  ]
 },
 {
  "vix": "DisplayRect.vix",
  "group": "Display",
  "family": "Action",
  "mode": "Rectangle",
  "category": "Shapes",
  "params": [
   {
    "name": "Clear Screen",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   },
   {
    "name": "X",
    "type": "Single",
    "dir": "Input",
    "default": "0",
    "min": "-177",
    "max": "177"
   },
   {
    "name": "Y",
    "type": "Single",
    "dir": "Input",
    "default": "0",
    "min": "-127",
    "max": "127"
   },
   {
    "name": "Width",
    "type": "Single",
    "dir": "Input",
    "default": "80",
    "min": "0",
    "max": "355"
   },
   {
    "name": "Height",
    "type": "Single",
    "dir": "Input",
    "default": "80",
    "min": "0",
    "max": "255"
   },
   {
    "name": "Fill",
    "type": "Boolean",
    "dir": "Input",
    "default": "False"
   },
   {
    "name": "Invert Color",
    "type": "Boolean",
    "dir": "Input",
    "default": "False"
   }
  ]
 },
 {
  "vix": "DisplayPoint.vix",
  "group": "Display",
  "family": "Action",
  "mode": "Point",
  "category": "Shapes",
  "params": [
   {
    "name": "Clear Screen",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   },
   {
    "name": "X",
    "type": "Single",
    "dir": "Input",
    "default": "0",
    "min": "-177",
    "max": "177"
   },
   {
    "name": "Y",
    "type": "Single",
    "dir": "Input",
    "default": "0",
    "min": "-127",
    "max": "127"
   },
   {
    "name": "Invert Color",
    "type": "Boolean",
    "dir": "Input",
    "default": "False"
   }
  ]
 },
 {
  "vix": "DisplayClear.vix",
  "group": "Display",
  "family": "Action",
  "mode": "Clear",
  "params": []
 },
 {
  "vix": "PlaySoundStop.vix",
  "group": "Sound",
  "family": "Action",
  "mode": "Stop",
  "params": []
 },
 {
  "vix": "PlaySoundFile.vix",
  "group": "Sound",
  "family": "Action",
  "mode": "File",
  "params": [
   {
    "name": "Name",
    "type": "String",
    "dir": "Input",
    "default": "Hello",
    "directive": "ExternalFileSoundDependency"
   },
   {
    "name": "Volume",
    "type": "Single",
    "dir": "Input",
    "default": "100",
    "min": "0",
    "max": "100"
   },
   {
    "name": "Play Type",
    "type": "UInt16",
    "dir": "Input",
    "default": "0"
   }
  ]
 },
 {
  "vix": "PlayTone.vix",
  "group": "Sound",
  "family": "Action",
  "mode": "Tone",
  "params": [
   {
    "name": "Frequency",
    "type": "Single",
    "dir": "Input",
    "default": "440",
    "min": "250",
    "max": "10000"
   },
   {
    "name": "Duration",
    "type": "Single",
    "dir": "Input",
    "default": "1",
    "min": "0"
   },
   {
    "name": "Volume",
    "type": "Single",
    "dir": "Input",
    "default": "100",
    "min": "0",
    "max": "100"
   },
   {
    "name": "Play Type",
    "type": "UInt16",
    "dir": "Input",
    "default": "0"
   }
  ]
 },
 {
  "vix": "PlayNote.vix",
  "group": "Sound",
  "family": "Action",
  "mode": "Note",
  "params": [
   {
    "name": "Note",
    "type": "String",
    "dir": "Input",
    "default": "A5"
   },
   {
    "name": "Duration",
    "type": "Single",
    "dir": "Input",
    "default": "1",
    "min": "0"
   },
   {
    "name": "Volume",
    "type": "Single",
    "dir": "Input",
    "default": "100",
    "min": "0",
    "max": "100"
   },
   {
    "name": "Play Type",
    "type": "UInt16",
    "dir": "Input",
    "default": "0"
   }
  ]
 },
 {
  "vix": "LedOff.vix",
  "group": "LED",
  "family": "Action",
  "mode": "Off",
  "params": []
 },
 {
  "vix": "LedOn.vix",
  "group": "LED",
  "family": "Action",
  "mode": "On",
  "params": [
   {
    "name": "Color",
    "type": "Int32",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Pulse",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   }
  ]
 },
 {
  "vix": "LedReset.vix",
  "group": "LED",
  "family": "Action",
  "mode": "Reset",
  "params": []
 },
 {
  "vix": "X3.Lib:GlobalGetString",
  "group": "Variable",
  "family": "DataOperations",
  "mode": "ReadText",
  "category": "Read",
  "params": [
   {
    "name": "name",
    "type": "String",
    "dir": "Input",
    "default": ""
   },
   {
    "name": "valueOut",
    "type": "String",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "X3.Lib:GlobalGetSingle",
  "group": "Variable",
  "family": "DataOperations",
  "mode": "ReadNumeric",
  "category": "Read",
  "params": [
   {
    "name": "name",
    "type": "String",
    "dir": "Input",
    "default": ""
   },
   {
    "name": "valueOut",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "X3.Lib:GlobalGetBoolean",
  "group": "Variable",
  "family": "DataOperations",
  "mode": "ReadBoolean",
  "category": "Read",
  "params": [
   {
    "name": "name",
    "type": "String",
    "dir": "Input",
    "default": ""
   },
   {
    "name": "valueOut",
    "type": "Boolean",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "X3.Lib:GlobalGetNumericArray",
  "group": "Variable",
  "family": "DataOperations",
  "mode": "ReadNumericArray",
  "category": "Read",
  "params": [
   {
    "name": "name",
    "type": "String",
    "dir": "Input",
    "default": ""
   },
   {
    "name": "valueOut",
    "type": "Single[]",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "X3.Lib:GlobalGetBooleanArray",
  "group": "Variable",
  "family": "DataOperations",
  "mode": "ReadBooleanArray",
  "category": "Read",
  "params": [
   {
    "name": "name",
    "type": "String",
    "dir": "Input",
    "default": ""
   },
   {
    "name": "valueOut",
    "type": "Boolean[]",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "X3.Lib:GlobalSetString",
  "group": "Variable",
  "family": "DataOperations",
  "mode": "WriteText",
  "category": "Write",
  "params": [
   {
    "name": "name",
    "type": "String",
    "dir": "Input",
    "default": ""
   },
   {
    "name": "valueIn",
    "type": "String",
    "dir": "Input",
    "default": ""
   }
  ]
 },
 {
  "vix": "X3.Lib:GlobalSetSingle",
  "group": "Variable",
  "family": "DataOperations",
  "mode": "WriteNumeric",
  "category": "Write",
  "params": [
   {
    "name": "name",
    "type": "String",
    "dir": "Input",
    "default": ""
   },
   {
    "name": "valueIn",
    "type": "Single",
    "dir": "Input",
    "default": "0"
   }
  ]
 },
 {
  "vix": "X3.Lib:GlobalSetBoolean",
  "group": "Variable",
  "family": "DataOperations",
  "mode": "WriteBoolean",
  "category": "Write",
  "params": [
   {
    "name": "name",
    "type": "String",
    "dir": "Input",
    "default": ""
   },
   {
    "name": "valueIn",
    "type": "Boolean",
    "dir": "Input",
    "default": "False"
   }
  ]
 },
 {
  "vix": "X3.Lib:GlobalSetNumericArray",
  "group": "Variable",
  "family": "DataOperations",
  "mode": "WriteNumericArray",
  "category": "Write",
  "params": [
   {
    "name": "name",
    "type": "String",
    "dir": "Input",
    "default": ""
   },
   {
    "name": "valueIn",
    "type": "Single[]",
    "dir": "Input",
    "default": "[]"
   }
  ]
 },
 {
  "vix": "X3.Lib:GlobalSetBooleanArray",
  "group": "Variable",
  "family": "DataOperations",
  "mode": "WriteBooleanArray",
  "category": "Write",
  "params": [
   {
    "name": "name",
    "type": "String",
    "dir": "Input",
    "default": ""
   },
   {
    "name": "valueIn",
    "type": "Boolean[]",
    "dir": "Input",
    "default": "[]"
   }
  ]
 },
 {
  "vix": "X3.Lib:GlobalConstString",
  "group": "Constant",
  "family": "DataOperations",
  "mode": "Text",
  "params": [
   {
    "name": "valueIn",
    "type": "String",
    "dir": "Input",
    "default": ""
   },
   {
    "name": "valueOut",
    "type": "String",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "X3.Lib:GlobalConstSingle",
  "group": "Constant",
  "family": "DataOperations",
  "mode": "Numeric",
  "params": [
   {
    "name": "valueIn",
    "type": "Single",
    "dir": "Input",
    "default": "0"
   },
   {
    "name": "valueOut",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "X3.Lib:GlobalConstBoolean",
  "group": "Constant",
  "family": "DataOperations",
  "mode": "Boolean",
  "params": [
   {
    "name": "valueIn",
    "type": "Boolean",
    "dir": "Input",
    "default": "False"
   },
   {
    "name": "valueOut",
    "type": "Boolean",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "X3.Lib:GlobalConstNumericArray",
  "group": "Constant",
  "family": "DataOperations",
  "mode": "NumericArray",
  "params": [
   {
    "name": "valueIn",
    "type": "Single[]",
    "dir": "Input",
    "default": "[]"
   },
   {
    "name": "valueOut",
    "type": "Single[]",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "X3.Lib:GlobalConstBooleanArray",
  "group": "Constant",
  "family": "DataOperations",
  "mode": "BooleanArray",
  "params": [
   {
    "name": "valueIn",
    "type": "Boolean[]",
    "dir": "Input",
    "default": "[]"
   },
   {
    "name": "valueOut",
    "type": "Boolean[]",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "ArrayBuild.vix",
  "group": "ArrayOperations",
  "family": "DataOperations",
  "mode": "Append_Numeric",
  "category": "Append",
  "params": [
   {
    "name": "arrayInNumeric",
    "type": "Single[]",
    "dir": "Input",
    "default": "[0]"
   },
   {
    "name": "valueIn",
    "type": "Single",
    "dir": "Input",
    "default": "0"
   },
   {
    "name": "arrayOutNumeric",
    "type": "Single[]",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "ArrayBuildBoolean.vix",
  "group": "ArrayOperations",
  "family": "DataOperations",
  "mode": "Append_Boolean",
  "category": "Append",
  "params": [
   {
    "name": "arrayInBoolean",
    "type": "Boolean[]",
    "dir": "Input",
    "default": "[False]"
   },
   {
    "name": "valueIn",
    "type": "Boolean",
    "dir": "Input",
    "default": "False"
   },
   {
    "name": "arrayOutBoolean",
    "type": "Boolean[]",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "ArrayReadAtIndex.vix",
  "group": "ArrayOperations",
  "family": "DataOperations",
  "mode": "ReadAtIndex_Numeric",
  "category": "ReadAtIndex",
  "params": [
   {
    "name": "arrayInNumeric",
    "type": "Single[]",
    "dir": "Input",
    "default": "[0]"
   },
   {
    "name": "Index",
    "type": "Single",
    "dir": "Input",
    "default": "0",
    "min": "0"
   },
   {
    "name": "valueOut",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "ArrayReadAtIndexBoolean.vix",
  "group": "ArrayOperations",
  "family": "DataOperations",
  "mode": "ReadAtIndex_Boolean",
  "category": "ReadAtIndex",
  "params": [
   {
    "name": "arrayInBoolean",
    "type": "Boolean[]",
    "dir": "Input",
    "default": "[False]"
   },
   {
    "name": "Index",
    "type": "Single",
    "dir": "Input",
    "default": "0",
    "min": "0"
   },
   {
    "name": "valueOut",
    "type": "Boolean",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "ArrayWriteAtIndex.vix",
  "group": "ArrayOperations",
  "family": "DataOperations",
  "mode": "WriteAtIndex_Numeric",
  "category": "WriteAtIndex",
  "params": [
   {
    "name": "arrayInNumeric",
    "type": "Single[]",
    "dir": "Input",
    "default": "[0]"
   },
   {
    "name": "Index",
    "type": "Single",
    "dir": "Input",
    "default": "0",
    "min": "0"
   },
   {
    "name": "valueIn",
    "type": "Single",
    "dir": "Input",
    "default": "0"
   },
   {
    "name": "arrayOutNumeric",
    "type": "Single[]",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "ArrayWriteAtIndexBoolean.vix",
  "group": "ArrayOperations",
  "family": "DataOperations",
  "mode": "WriteAtIndex_Boolean",
  "category": "WriteAtIndex",
  "params": [
   {
    "name": "arrayInBoolean",
    "type": "Boolean[]",
    "dir": "Input",
    "default": "[False]"
   },
   {
    "name": "Index",
    "type": "Single",
    "dir": "Input",
    "default": "0",
    "min": "0"
   },
   {
    "name": "valueIn",
    "type": "Boolean",
    "dir": "Input",
    "default": "False"
   },
   {
    "name": "arrayOutBoolean",
    "type": "Boolean[]",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "ArrayGetSize.vix",
  "group": "ArrayOperations",
  "family": "DataOperations",
  "mode": "Length_Numeric",
  "category": "Length",
  "params": [
   {
    "name": "arrayInNumeric",
    "type": "Single[]",
    "dir": "Input",
    "default": "[0]"
   },
   {
    "name": "Size",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "ArrayGetSizeBoolean.vix",
  "group": "ArrayOperations",
  "family": "DataOperations",
  "mode": "Length_Boolean",
  "category": "Length",
  "params": [
   {
    "name": "arrayInBoolean",
    "type": "Boolean[]",
    "dir": "Input",
    "default": "[False]"
   },
   {
    "name": "Size",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "Boolean_And.vix",
  "group": "BooleanOperations",
  "family": "DataOperations",
  "mode": "And",
  "params": [
   {
    "name": "A",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   },
   {
    "name": "B",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "Boolean_Or.vix",
  "group": "BooleanOperations",
  "family": "DataOperations",
  "mode": "Or",
  "params": [
   {
    "name": "A",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   },
   {
    "name": "B",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "Boolean_XOr.vix",
  "group": "BooleanOperations",
  "family": "DataOperations",
  "mode": "XOR",
  "params": [
   {
    "name": "A",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   },
   {
    "name": "B",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "Boolean_Not.vix",
  "group": "BooleanOperations",
  "family": "DataOperations",
  "mode": "Not",
  "params": [
   {
    "name": "A",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "Arithmetic_Add.vix",
  "group": "Math",
  "family": "DataOperations",
  "mode": "Add",
  "params": [
   {
    "name": "X",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Y",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Result",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "Arithmetic_Subtract.vix",
  "group": "Math",
  "family": "DataOperations",
  "mode": "Subtract",
  "params": [
   {
    "name": "X",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Y",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Result",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "Arithmetic_Divide.vix",
  "group": "Math",
  "family": "DataOperations",
  "mode": "Divide",
  "params": [
   {
    "name": "X",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Y",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Result",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "Arithmetic_Multiply.vix",
  "group": "Math",
  "family": "DataOperations",
  "mode": "Multiply",
  "params": [
   {
    "name": "X",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Y",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Result",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "Arithmetic_AbsoluteValue.vix",
  "group": "Math",
  "family": "DataOperations",
  "mode": "AbsoluteValue",
  "params": [
   {
    "name": "X",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Result",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "Arithmetic_SquareRoot.vix",
  "group": "Math",
  "family": "DataOperations",
  "mode": "SquareRoot",
  "params": [
   {
    "name": "X",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Result",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "Arithmetic_Power.vix",
  "group": "Math",
  "family": "DataOperations",
  "mode": "Exponent",
  "params": [
   {
    "name": "Base",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Exponent",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Result",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "X3Placeholder_2A058539-ED76-4476-93FE-CCE8AA559C5A_MathEquation.vix",
  "group": "Math",
  "family": "DataOperations",
  "mode": "Advanced",
  "params": [
   {
    "name": "X",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Y",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "C",
    "type": "Single",
    "dir": "Input",
    "default": "0"
   },
   {
    "name": "D",
    "type": "Single",
    "dir": "Input",
    "default": "0"
   },
   {
    "name": "Equation",
    "type": "String",
    "dir": "Input",
    "default": "a+b-c*d",
    "directive": "Equation"
   },
   {
    "name": "Result",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "Round_Nearest.vix",
  "group": "Round",
  "family": "DataOperations",
  "mode": "Nearest",
  "params": [
   {
    "name": "Input",
    "type": "Single",
    "dir": "Input",
    "default": "4.75"
   },
   {
    "name": "Output Result",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "Round_Up.vix",
  "group": "Round",
  "family": "DataOperations",
  "mode": "Up",
  "params": [
   {
    "name": "Input",
    "type": "Single",
    "dir": "Input",
    "default": "4.75"
   },
   {
    "name": "Output Result",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "Round_Down.vix",
  "group": "Round",
  "family": "DataOperations",
  "mode": "Down",
  "params": [
   {
    "name": "Input",
    "type": "Single",
    "dir": "Input",
    "default": "4.75"
   },
   {
    "name": "Output Result",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "Round_Truncate.vix",
  "group": "Round",
  "family": "DataOperations",
  "mode": "Truncate",
  "params": [
   {
    "name": "Input",
    "type": "Single",
    "dir": "Input",
    "default": "4.75"
   },
   {
    "name": "Number of Decimals",
    "type": "Single",
    "dir": "Input",
    "default": "1",
    "min": "0",
    "max": "4"
   },
   {
    "name": "Output Result",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "Comparison_Equal.vix",
  "group": "Compare",
  "family": "DataOperations",
  "mode": "Equal",
  "params": [
   {
    "name": "x",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "y",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "Comparison_NotEqual.vix",
  "group": "Compare",
  "family": "DataOperations",
  "mode": "NotEqual",
  "params": [
   {
    "name": "x",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "y",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "Comparison_Greater.vix",
  "group": "Compare",
  "family": "DataOperations",
  "mode": "GreaterThan",
  "params": [
   {
    "name": "x",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "y",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "Comparison_GreaterEqual.vix",
  "group": "Compare",
  "family": "DataOperations",
  "mode": "GreaterOrEqual",
  "params": [
   {
    "name": "x",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "y",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "Comparison_Less.vix",
  "group": "Compare",
  "family": "DataOperations",
  "mode": "LessThan",
  "params": [
   {
    "name": "x",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "y",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "Comparison_LessEqual.vix",
  "group": "Compare",
  "family": "DataOperations",
  "mode": "LessOrEqual",
  "params": [
   {
    "name": "x",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "y",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "InsideRange.vix",
  "group": "Range",
  "family": "DataOperations",
  "mode": "Inside",
  "params": [
   {
    "name": "Test Value",
    "type": "Single",
    "dir": "Input",
    "default": "50"
   },
   {
    "name": "Lower Bound",
    "type": "Single",
    "dir": "Input",
    "default": "25"
   },
   {
    "name": "Upper Bound",
    "type": "Single",
    "dir": "Input",
    "default": "75"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "OutsideRange.vix",
  "group": "Range",
  "family": "DataOperations",
  "mode": "Outside",
  "params": [
   {
    "name": "Test Value",
    "type": "Single",
    "dir": "Input",
    "default": "50"
   },
   {
    "name": "Lower Bound",
    "type": "Single",
    "dir": "Input",
    "default": "25"
   },
   {
    "name": "Upper Bound",
    "type": "Single",
    "dir": "Input",
    "default": "75"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "ConcatenateStrings.vix",
  "group": "Text",
  "family": "DataOperations",
  "mode": "Merge",
  "params": [
   {
    "name": "A",
    "type": "String",
    "dir": "Input",
    "default": ""
   },
   {
    "name": "B",
    "type": "String",
    "dir": "Input",
    "default": ""
   },
   {
    "name": "C",
    "type": "String",
    "dir": "Input",
    "default": ""
   },
   {
    "name": "Result",
    "type": "String",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "RandomSingle.vix",
  "group": "Random",
  "family": "DataOperations",
  "mode": "Numeric",
  "params": [
   {
    "name": "Lower",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Upper",
    "type": "Single",
    "dir": "Input",
    "default": "10"
   },
   {
    "name": "Number",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "RandomBoolean.vix",
  "group": "Random",
  "family": "DataOperations",
  "mode": "Boolean",
  "params": [
   {
    "name": "Percent True",
    "type": "Single",
    "dir": "Input",
    "default": "50",
    "min": "0",
    "max": "100"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "X3.Lib:StartBlockTest",
  "group": "StartBlock",
  "family": "FlowControl",
  "mode": "Start",
  "params": [
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   }
  ]
 },
 {
  "vix": "TimeCompare.vix",
  "group": "Wait",
  "family": "FlowControl",
  "mode": "Timer",
  "params": [
   {
    "name": "How Long",
    "type": "Single",
    "dir": "Input",
    "default": "1",
    "min": "0"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   }
  ]
 },
 {
  "vix": "StopNever.vix",
  "group": "LoopCondition",
  "family": "FlowControl",
  "mode": "Unlimited",
  "params": [
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   }
  ]
 },
 {
  "vix": "StopAfterNumberIterations.vix",
  "group": "LoopCondition",
  "family": "FlowControl",
  "mode": "Count",
  "params": [
   {
    "name": "Iterations To Run",
    "type": "Int32",
    "dir": "Input",
    "default": "1",
    "min": "0"
   },
   {
    "name": "LoopIterationCount",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "LoopIterationCount"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   }
  ]
 },
 {
  "vix": "StopIfTrue.vix",
  "group": "LoopCondition",
  "family": "FlowControl",
  "mode": "Boolean",
  "params": [
   {
    "name": "Do Stop",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   }
  ]
 },
 {
  "vix": "TimeCompareLoop.vix",
  "group": "LoopCondition",
  "family": "FlowControl",
  "mode": "Time",
  "params": [
   {
    "name": "How Long",
    "type": "Single",
    "dir": "Input",
    "default": "5",
    "min": "0"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   }
  ]
 },
 {
  "vix": "CaseSelector_String.vix",
  "group": "CaseSelector",
  "family": "FlowControl",
  "mode": "String",
  "params": [
   {
    "name": "String",
    "type": "String",
    "dir": "Input",
    "default": ""
   },
   {
    "name": "Result",
    "type": "String",
    "dir": "Output",
    "directive": "Result"
   }
  ]
 },
 {
  "vix": "CaseSelector_Boolean.vix",
  "group": "CaseSelector",
  "family": "FlowControl",
  "mode": "Boolean",
  "params": [
   {
    "name": "Boolean",
    "type": "Boolean",
    "dir": "Input",
    "default": "False"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   }
  ]
 },
 {
  "vix": "CaseSelector_Numeric.vix",
  "group": "CaseSelector",
  "family": "FlowControl",
  "mode": "Numeric",
  "params": [
   {
    "name": "Number",
    "type": "Int32",
    "dir": "Input",
    "default": "0"
   },
   {
    "name": "Result",
    "type": "Int32",
    "dir": "Output",
    "directive": "Result"
   }
  ]
 },
 {
  "vix": "ToggleInterrupt.vix",
  "group": "Interrupt",
  "family": "FlowControl",
  "mode": "Interrupt",
  "params": [
   {
    "name": "InterruptValue",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "InterruptValue"
   },
   {
    "name": "InterruptName",
    "type": "String",
    "dir": "Input",
    "default": "01",
    "directive": "InterruptName"
   }
  ]
 },
 {
  "vix": "LoopIndex.vix",
  "group": "LoopIndex",
  "family": "FlowControl",
  "mode": "LoopIndex",
  "params": [
   {
    "name": "LoopIterationCount",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "LoopIterationCount"
   },
   {
    "name": "Loop Index",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "ButtonValue.vix",
  "group": "BrickButton",
  "family": "Sensor",
  "mode": "Measure",
  "interface": "Selector",
  "params": [
   {
    "name": "Value",
    "type": "Single",
    "dir": "Output",
    "directive": "Result"
   }
  ]
 },
 {
  "vix": "ButtonCompare.vix",
  "group": "BrickButton",
  "family": "Sensor",
  "mode": "Compare",
  "interface": "Compare",
  "params": [
   {
    "name": "Buttons",
    "type": "Single[]",
    "dir": "Input",
    "default": "[2]"
   },
   {
    "name": "Action",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Value",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "ButtonChange.vix",
  "group": "BrickButton",
  "family": "Sensor",
  "mode": "ChangeBrickButton",
  "interface": "Change",
  "params": [
   {
    "name": "Value",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "ColorValue.vix",
  "group": "ColorSensor",
  "family": "Sensor",
  "mode": "MeasureColor",
  "interface": "Selector",
  "hw": {
   "name": "COL-COLOR",
   "id": "2",
   "range": "0,8",
   "unit": ""
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "Color",
    "type": "Single",
    "dir": "Output",
    "directive": "Result"
   }
  ]
 },
 {
  "vix": "ColorReflectedIntensity.vix",
  "group": "ColorSensor",
  "family": "Sensor",
  "mode": "MeasureReflectedLight",
  "interface": "Measure",
  "hw": {
   "name": "COL-REFLECT",
   "id": "0",
   "range": "0,100",
   "unit": "%"
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "Value",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "ColorAmbientIntensity.vix",
  "group": "ColorSensor",
  "family": "Sensor",
  "mode": "MeasureAmbientLight",
  "interface": "Measure",
  "hw": {
   "name": "COL-AMBIENT",
   "id": "1",
   "range": "0,100",
   "unit": "%"
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "Value",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "ColorCompare.vix",
  "group": "ColorSensor",
  "family": "Sensor",
  "mode": "CompareColor",
  "interface": "Compare",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "Set of colors",
    "type": "Single[]",
    "dir": "Input",
    "default": "[5]"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Color",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "ColorReflectedIntensityCompare.vix",
  "group": "ColorSensor",
  "family": "Sensor",
  "mode": "CompareReflectedLight",
  "interface": "Compare",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "Comparison",
    "type": "Int32",
    "dir": "Input",
    "default": "4"
   },
   {
    "name": "Threshold",
    "type": "Single",
    "dir": "Input",
    "default": "50",
    "min": "0",
    "max": "100"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Value",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "ColorAmbientIntensityCompare.vix",
  "group": "ColorSensor",
  "family": "Sensor",
  "mode": "CompareAmbientLight",
  "interface": "Compare",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "Comparison",
    "type": "Int32",
    "dir": "Input",
    "default": "4"
   },
   {
    "name": "Threshold",
    "type": "Single",
    "dir": "Input",
    "default": "50",
    "min": "0",
    "max": "100"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Value",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "ColorChange.vix",
  "group": "ColorSensor",
  "family": "Sensor",
  "mode": "ChangeColor",
  "interface": "Change",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "Color",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "ColorReflectedIntensityChange.vix",
  "group": "ColorSensor",
  "family": "Sensor",
  "mode": "ChangeReflectedLight",
  "interface": "Change",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "Direction",
    "type": "UInt32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "Amount",
    "type": "Single",
    "dir": "Input",
    "default": "10"
   },
   {
    "name": "Value",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "ColorAmbientIntensityChange.vix",
  "group": "ColorSensor",
  "family": "Sensor",
  "mode": "ChangeAmbientLight",
  "interface": "Change",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "Direction",
    "type": "UInt32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "Amount",
    "type": "Single",
    "dir": "Input",
    "default": "10"
   },
   {
    "name": "Value",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "ColorCalibrateMin.vix",
  "group": "ColorSensor",
  "family": "Sensor",
  "mode": "CalibrateMinColor",
  "category": "ReflectedLight",
  "params": [
   {
    "name": "CalibrateValueMin",
    "type": "Single",
    "dir": "Input",
    "default": "0",
    "min": "0",
    "max": "100"
   }
  ]
 },
 {
  "vix": "ColorCalibrateMax.vix",
  "group": "ColorSensor",
  "family": "Sensor",
  "mode": "CalibrateMaxColor",
  "category": "ReflectedLight",
  "params": [
   {
    "name": "CalibrateValueMax",
    "type": "Single",
    "dir": "Input",
    "default": "100",
    "min": "0",
    "max": "100"
   }
  ]
 },
 {
  "vix": "ColorCalibrateDefault.vix",
  "group": "ColorSensor",
  "family": "Sensor",
  "mode": "CalibrateResetColor",
  "category": "ReflectedLight",
  "params": []
 },
 {
  "vix": "GyroDegrees.vix",
  "group": "Gyro",
  "family": "Sensor",
  "mode": "MeasureAngle",
  "interface": "Measure",
  "hw": {
   "name": "GYRO-ANG",
   "id": "0",
   "range": "-180,180",
   "unit": "deg"
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.2",
    "directive": "OneInputPort"
   },
   {
    "name": "Angle",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "GyroRate.vix",
  "group": "Gyro",
  "family": "Sensor",
  "mode": "MeasureRate",
  "interface": "Measure",
  "hw": {
   "name": "GYRO-RATE",
   "id": "1",
   "range": "-440,440",
   "unit": "d/s"
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.2",
    "directive": "OneInputPort"
   },
   {
    "name": "Rate",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "GyroAngleAndRate.vix",
  "group": "Gyro",
  "family": "Sensor",
  "mode": "MeasureAngleAndRate",
  "interface": "MultiMeasure",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.2",
    "directive": "OneInputPort"
   },
   {
    "name": "Angle",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "Rate",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "GyroAngleCompare.vix",
  "group": "Gyro",
  "family": "Sensor",
  "mode": "CompareAngle",
  "interface": "Compare",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.2",
    "directive": "OneInputPort"
   },
   {
    "name": "Comparison",
    "type": "Int32",
    "dir": "Input",
    "default": "4"
   },
   {
    "name": "Threshold",
    "type": "Single",
    "dir": "Input",
    "default": "90"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Angle",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "GyroRateCompare.vix",
  "group": "Gyro",
  "family": "Sensor",
  "mode": "CompareRate",
  "interface": "Compare",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.2",
    "directive": "OneInputPort"
   },
   {
    "name": "Comparison",
    "type": "Int32",
    "dir": "Input",
    "default": "4"
   },
   {
    "name": "Threshold",
    "type": "Single",
    "dir": "Input",
    "default": "90"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Rate",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "GyroReset.vix",
  "group": "Gyro",
  "family": "Sensor",
  "mode": "Reset",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.2",
    "directive": "OneInputPort"
   }
  ]
 },
 {
  "vix": "DeltaWaitGyroAngle.vix",
  "group": "Gyro",
  "family": "Sensor",
  "mode": "ChangeAngle",
  "interface": "Change",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.2",
    "directive": "OneInputPort"
   },
   {
    "name": "Direction",
    "type": "Int32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "Change",
    "type": "Single",
    "dir": "Input",
    "default": "10"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Angle",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "DeltaWaitGyroRate.vix",
  "group": "Gyro",
  "family": "Sensor",
  "mode": "ChangeRate",
  "interface": "Change",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.2",
    "directive": "OneInputPort"
   },
   {
    "name": "Direction",
    "type": "Int32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "Change",
    "type": "Single",
    "dir": "Input",
    "default": "10"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Rate",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "IRProximity.vix",
  "group": "InfraredSensor",
  "family": "Sensor",
  "mode": "MeasureProximity",
  "interface": "Measure",
  "hw": {
   "name": "IR-PROX",
   "id": "0",
   "range": "0,100",
   "unit": "%"
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.4",
    "directive": "OneInputPort"
   },
   {
    "name": "Proximity",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "IRSeeker.vix",
  "group": "InfraredSensor",
  "family": "Sensor",
  "mode": "MeasureBeaconSeeker",
  "interface": "MultiMeasure",
  "hw": {
   "name": "IR-SEEK",
   "id": "1",
   "range": "0,100",
   "unit": "%"
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.4",
    "directive": "OneInputPort"
   },
   {
    "name": "Channel",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Heading",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "Proximity",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "Valid",
    "type": "Boolean",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "IRSeekerDataloggingHeading.vix",
  "group": "InfraredSensor",
  "family": "Sensor",
  "mode": "MeasureBeaconSeekerDataloggingHeading",
  "interface": "MultiMeasureSlice",
  "hw": {
   "name": "IR-SEEK",
   "id": "1",
   "range": "-25,25",
   "unit": "deg"
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.4",
    "directive": "OneInputPort"
   },
   {
    "name": "Heading",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "IRSeekerDataloggingProximity.vix",
  "group": "InfraredSensor",
  "family": "Sensor",
  "mode": "MeasureBeaconSeekerDataloggingProximity",
  "interface": "MultiMeasureSlice",
  "hw": {
   "name": "IR-SEEK",
   "id": "1",
   "range": "0,100",
   "unit": "%"
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.4",
    "directive": "OneInputPort"
   },
   {
    "name": "Proximity",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "IRRemote.vix",
  "group": "InfraredSensor",
  "family": "Sensor",
  "mode": "MeasureBeaconRemote",
  "interface": "Selector",
  "hw": {
   "name": "IR-REMOTE",
   "id": "2",
   "range": "0,10",
   "unit": "btn"
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.4",
    "directive": "OneInputPort"
   },
   {
    "name": "Channel",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Button",
    "type": "Single",
    "dir": "Output",
    "directive": "Result"
   }
  ]
 },
 {
  "vix": "IRProximityCompare.vix",
  "group": "InfraredSensor",
  "family": "Sensor",
  "mode": "CompareProximity",
  "interface": "Compare",
  "hw": {
   "name": "IR_PROX",
   "id": "0",
   "range": "0,100",
   "unit": "%"
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.4",
    "directive": "OneInputPort"
   },
   {
    "name": "Comparison",
    "type": "Int32",
    "dir": "Input",
    "default": "4"
   },
   {
    "name": "Threshold",
    "type": "Single",
    "dir": "Input",
    "default": "50",
    "min": "0",
    "max": "100"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Proximity",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "IRTrackerCompareHeading.vix",
  "group": "InfraredSensor",
  "family": "Sensor",
  "mode": "CompareBeaconSeekerHeading",
  "interface": "Compare",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.4",
    "directive": "OneInputPort"
   },
   {
    "name": "Channel",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Comparison",
    "type": "Int32",
    "dir": "Input",
    "default": "4"
   },
   {
    "name": "HeadingThreshold",
    "type": "Single",
    "dir": "Input",
    "default": "0",
    "min": "-25",
    "max": "25"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Heading",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "IRTrackerCompareProximity.vix",
  "group": "InfraredSensor",
  "family": "Sensor",
  "mode": "CompareBeaconSeekerProximity",
  "interface": "Compare",
  "hw": {
   "name": "IR_REMOTE",
   "id": "2",
   "range": "0,10",
   "unit": "btn"
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.4",
    "directive": "OneInputPort"
   },
   {
    "name": "Channel",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Comparison",
    "type": "Int32",
    "dir": "Input",
    "default": "4"
   },
   {
    "name": "Threshold",
    "type": "Single",
    "dir": "Input",
    "default": "50",
    "min": "0",
    "max": "100"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Proximity",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "IRRemoteCompare.vix",
  "group": "InfraredSensor",
  "family": "Sensor",
  "mode": "CompareRemote",
  "interface": "Compare",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.4",
    "directive": "OneInputPort"
   },
   {
    "name": "Channel",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Set of remote button IDs",
    "type": "Single[]",
    "dir": "Input",
    "default": "[1]"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Button",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "IRProximityChange.vix",
  "group": "InfraredSensor",
  "family": "Sensor",
  "mode": "ChangeProximity",
  "interface": "Change",
  "hw": {
   "name": "IR_PROX",
   "id": "0",
   "range": "0,100",
   "unit": "%"
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.4",
    "directive": "OneInputPort"
   },
   {
    "name": "Direction",
    "type": "UInt32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "Amount",
    "type": "Single",
    "dir": "Input",
    "default": "10"
   },
   {
    "name": "Proximity",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "IRTrackerChangeHeading.vix",
  "group": "InfraredSensor",
  "family": "Sensor",
  "mode": "ChangeHeading",
  "interface": "Change",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.4",
    "directive": "OneInputPort"
   },
   {
    "name": "Channel",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Direction",
    "type": "UInt32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "HeadingAmount",
    "type": "Single",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Heading",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "IRTrackerChangeProximity.vix",
  "group": "InfraredSensor",
  "family": "Sensor",
  "mode": "ChangeBeaconProximity",
  "interface": "Change",
  "hw": {
   "name": "IR_REMOTE",
   "id": "2",
   "range": "0,10",
   "unit": "btn"
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.4",
    "directive": "OneInputPort"
   },
   {
    "name": "Channel",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Direction",
    "type": "UInt32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "Amount",
    "type": "Single",
    "dir": "Input",
    "default": "10"
   },
   {
    "name": "Proximity",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "IRRemoteChange.vix",
  "group": "InfraredSensor",
  "family": "Sensor",
  "mode": "ChangeRemote",
  "interface": "Change",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.4",
    "directive": "OneInputPort"
   },
   {
    "name": "Channel",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Button",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "RotationValue.vix",
  "group": "RotationSensor",
  "family": "Sensor",
  "mode": "MeasureDegrees",
  "interface": "Measure",
  "hw": {
   "name": "L-MOTOR-DEG",
   "id": "0",
   "range": "-180,180",
   "unit": "deg"
  },
  "params": [
   {
    "name": "MotorPort",
    "dir": "Input",
    "default": "A",
    "directive": "OneOutputPort"
   },
   {
    "name": "Degrees",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "RotationValueRotations.vix",
  "group": "RotationSensor",
  "family": "Sensor",
  "mode": "MeasureRotation",
  "interface": "Measure",
  "hw": {
   "name": "L-MOTOR-ROT",
   "id": "1",
   "range": "-100,100",
   "unit": "rot"
  },
  "params": [
   {
    "name": "MotorPort",
    "dir": "Input",
    "default": "A",
    "directive": "OneOutputPort"
   },
   {
    "name": "Rotations",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "MotorSpeedSensor.vix",
  "group": "RotationSensor",
  "family": "Sensor",
  "mode": "MeasureCurrentSpeed",
  "interface": "Measure",
  "hw": {
   "name": "L-MOTOR-SPD",
   "id": "2",
   "range": "0,100",
   "unit": "%"
  },
  "params": [
   {
    "name": "MotorPort",
    "dir": "Input",
    "default": "A",
    "directive": "OneOutputPort"
   },
   {
    "name": "Speed",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "RotationDegreesCompare.vix",
  "group": "RotationSensor",
  "family": "Sensor",
  "mode": "CompareDegrees",
  "interface": "Compare",
  "params": [
   {
    "name": "MotorPort",
    "dir": "Input",
    "default": "A",
    "directive": "OneOutputPort"
   },
   {
    "name": "Comparison",
    "type": "Int32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "ThresholdDegrees",
    "type": "Single",
    "dir": "Input",
    "default": "90"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Degrees",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "RotationRotationsCompare.vix",
  "group": "RotationSensor",
  "family": "Sensor",
  "mode": "CompareRotation",
  "interface": "Compare",
  "params": [
   {
    "name": "MotorPort",
    "dir": "Input",
    "default": "A",
    "directive": "OneOutputPort"
   },
   {
    "name": "Comparison",
    "type": "Int32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "ThresholdRotations",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Rotations",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "MotorSpeedCompare.vix",
  "group": "RotationSensor",
  "family": "Sensor",
  "mode": "CompareCurrentSpeed",
  "interface": "Compare",
  "params": [
   {
    "name": "MotorPort",
    "dir": "Input",
    "default": "A",
    "directive": "OneOutputPort"
   },
   {
    "name": "Comparison",
    "type": "Int32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "ThresholdSpeed",
    "type": "Single",
    "dir": "Input",
    "default": "50"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Speed",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "RotationDegreesChange.vix",
  "group": "RotationSensor",
  "family": "Sensor",
  "mode": "ChangeDegrees",
  "interface": "Change",
  "params": [
   {
    "name": "MotorPort",
    "dir": "Input",
    "default": "A",
    "directive": "OneOutputPort"
   },
   {
    "name": "Direction",
    "type": "Int32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "Amount",
    "type": "Single",
    "dir": "Input",
    "default": "10"
   },
   {
    "name": "Degrees",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "RotationRotationsChange.vix",
  "group": "RotationSensor",
  "family": "Sensor",
  "mode": "ChangeRotation",
  "interface": "Change",
  "params": [
   {
    "name": "MotorPort",
    "dir": "Input",
    "default": "A",
    "directive": "OneOutputPort"
   },
   {
    "name": "Direction",
    "type": "Int32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "AmountRotations",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Rotations",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "MotorSpeedChange.vix",
  "group": "RotationSensor",
  "family": "Sensor",
  "mode": "ChangeSpeed",
  "interface": "Change",
  "params": [
   {
    "name": "MotorPort",
    "dir": "Input",
    "default": "A",
    "directive": "OneOutputPort"
   },
   {
    "name": "Direction",
    "type": "Int32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "Amount",
    "type": "Single",
    "dir": "Input",
    "default": "10"
   },
   {
    "name": "Speed",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "RotationReset.vix",
  "group": "RotationSensor",
  "family": "Sensor",
  "mode": "Reset",
  "params": [
   {
    "name": "MotorPort",
    "dir": "Input",
    "default": "A",
    "directive": "OneOutputPort"
   }
  ]
 },
 {
  "vix": "TemperatureValueCelsius.vix",
  "group": "TemperatureSensor",
  "family": "Sensor",
  "mode": "MeasureCelsius",
  "interface": "Measure",
  "hw": {
   "name": "NXT-TEMP-C",
   "id": "0",
   "range": "-20,120",
   "unit": "°C"
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.1",
    "directive": "OneInputPort"
   },
   {
    "name": "Celsius",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "TemperatureValueFahrenheit.vix",
  "group": "TemperatureSensor",
  "family": "Sensor",
  "mode": "MeasureFahrenheit",
  "interface": "Measure",
  "hw": {
   "name": "NXT-TEMP-F",
   "id": "1",
   "range": "-65, 260",
   "unit": "°F"
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.1",
    "directive": "OneInputPort"
   },
   {
    "name": "Fahrenheit",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "TemperatureCompareCelsius.vix",
  "group": "TemperatureSensor",
  "family": "Sensor",
  "mode": "CompareCelsius",
  "interface": "Compare",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.1",
    "directive": "OneInputPort"
   },
   {
    "name": "Comparison",
    "type": "Int32",
    "dir": "Input",
    "default": "4"
   },
   {
    "name": "ThresholdC",
    "type": "Single",
    "dir": "Input",
    "default": "25"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Celsius",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "TemperatureCompareFahrenheit.vix",
  "group": "TemperatureSensor",
  "family": "Sensor",
  "mode": "CompareFahrenheit",
  "interface": "Compare",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.1",
    "directive": "OneInputPort"
   },
   {
    "name": "Comparison",
    "type": "Int32",
    "dir": "Input",
    "default": "4"
   },
   {
    "name": "ThresholdF",
    "type": "Single",
    "dir": "Input",
    "default": "77"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Fahrenheit",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "TemperatureChangeCelsius.vix",
  "group": "TemperatureSensor",
  "family": "Sensor",
  "mode": "ChangeCelsius",
  "interface": "Change",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.1",
    "directive": "OneInputPort"
   },
   {
    "name": "Direction",
    "type": "Int32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "AmountC",
    "type": "Single",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Celsius",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "TemperatureChangeFahrenheit.vix",
  "group": "TemperatureSensor",
  "family": "Sensor",
  "mode": "ChangeFahrenheit",
  "interface": "Change",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.1",
    "directive": "OneInputPort"
   },
   {
    "name": "Direction",
    "type": "Int32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "Amount",
    "type": "Single",
    "dir": "Input",
    "default": "10"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Fahrenheit",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "TimerValue.vix",
  "group": "Timer",
  "family": "Sensor",
  "mode": "MeasureTime",
  "interface": "Measure",
  "params": [
   {
    "name": "Timer",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Timer Value",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "TimerCompare.vix",
  "group": "Timer",
  "family": "Sensor",
  "mode": "CompareTime",
  "interface": "Compare",
  "params": [
   {
    "name": "Timer",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Comparison",
    "type": "Int32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "Threshold",
    "type": "Single",
    "dir": "Input",
    "default": "5",
    "min": "0"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Timer Value",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "TimerChange.vix",
  "group": "Timer",
  "family": "Sensor",
  "mode": "ChangeTime",
  "interface": "Change",
  "params": [
   {
    "name": "Timer",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Amount",
    "type": "Single",
    "dir": "Input",
    "default": "5"
   },
   {
    "name": "Timer Value",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "TimerReset.vix",
  "group": "Timer",
  "family": "Sensor",
  "mode": "Reset",
  "params": [
   {
    "name": "Timer",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   }
  ]
 },
 {
  "vix": "TouchValue.vix",
  "group": "TouchSensor",
  "family": "Sensor",
  "mode": "Measure",
  "interface": "Measure",
  "hw": {
   "name": "TOUCH",
   "id": "0",
   "range": "0,1",
   "unit": ""
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.1",
    "directive": "OneInputPort"
   },
   {
    "name": "State",
    "type": "Boolean",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "TouchCompare.vix",
  "group": "TouchSensor",
  "family": "Sensor",
  "mode": "Compare",
  "interface": "Compare",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.1",
    "directive": "OneInputPort"
   },
   {
    "name": "Pressed, Released or Bumped",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Value",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "TouchChange.vix",
  "group": "TouchSensor",
  "family": "Sensor",
  "mode": "ChangeState",
  "interface": "Change",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.1",
    "directive": "OneInputPort"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "State",
    "type": "Boolean",
    "dir": "Output"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "DistanceCM.vix",
  "group": "UltrasonicSensor",
  "family": "Sensor",
  "mode": "MeasureCentimeters",
  "interface": "Measure",
  "hw": {
   "name": "US-DIST-CM",
   "id": "0",
   "range": "0,255",
   "unit": "cm"
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.4",
    "directive": "OneInputPort"
   },
   {
    "name": "Distance",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "DistanceInches.vix",
  "group": "UltrasonicSensor",
  "family": "Sensor",
  "mode": "MeasureInches",
  "interface": "Measure",
  "hw": {
   "name": "US-DIST-IN",
   "id": "1",
   "range": "0,100",
   "unit": "in"
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.4",
    "directive": "OneInputPort"
   },
   {
    "name": "DistanceInches",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "DistanceListen.vix",
  "group": "UltrasonicSensor",
  "family": "Sensor",
  "mode": "MeasurePresence",
  "interface": "Measure",
  "hw": {
   "name": "US-LISTEN",
   "id": "2",
   "range": "0,1",
   "unit": ""
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.4",
    "directive": "OneInputPort"
   },
   {
    "name": "Heard",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   }
  ]
 },
 {
  "vix": "DistanceCMCompare.vix",
  "group": "UltrasonicSensor",
  "family": "Sensor",
  "mode": "CompareCentimeters",
  "interface": "Compare",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.4",
    "directive": "OneInputPort"
   },
   {
    "name": "Comparison",
    "type": "Int32",
    "dir": "Input",
    "default": "4"
   },
   {
    "name": "Threshold",
    "type": "Single",
    "dir": "Input",
    "default": "50",
    "min": "0"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Distance",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "DistanceInchesCompare.vix",
  "group": "UltrasonicSensor",
  "family": "Sensor",
  "mode": "CompareInches",
  "interface": "Compare",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.4",
    "directive": "OneInputPort"
   },
   {
    "name": "Comparison",
    "type": "Int32",
    "dir": "Input",
    "default": "4"
   },
   {
    "name": "Threshold",
    "type": "Single",
    "dir": "Input",
    "default": "50",
    "min": "0"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "DistanceInches",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "DistanceListenCompare.vix",
  "group": "UltrasonicSensor",
  "family": "Sensor",
  "mode": "ComparePresence",
  "interface": "Compare",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.4",
    "directive": "OneInputPort"
   },
   {
    "name": "Heard",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   }
  ]
 },
 {
  "vix": "AdvDistanceCM.vix",
  "group": "UltrasonicSensor",
  "family": "Sensor",
  "mode": "Centimeters",
  "interface": "Measure",
  "category": "Advanced",
  "hw": {
   "name": "US-DIST-IN",
   "id": "3",
   "range": "0,255",
   "unit": "cm"
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.4",
    "directive": "OneInputPort"
   },
   {
    "name": "Measuring Mode",
    "type": "Int32",
    "dir": "Input",
    "default": "0"
   },
   {
    "name": "Distance",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "AdvDistanceInches.vix",
  "group": "UltrasonicSensor",
  "family": "Sensor",
  "mode": "Inches",
  "interface": "Measure",
  "category": "Advanced",
  "hw": {
   "name": "US-DIST-IN",
   "id": "4",
   "range": "0,100",
   "unit": "in"
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.4",
    "directive": "OneInputPort"
   },
   {
    "name": "Measuring Mode",
    "type": "Int32",
    "dir": "Input",
    "default": "0"
   },
   {
    "name": "DistanceInches",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "DeltaWaitDistanceCM.vix",
  "group": "UltrasonicSensor",
  "family": "Sensor",
  "mode": "ChangeDistanceCm",
  "interface": "Change",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.4",
    "directive": "OneInputPort"
   },
   {
    "name": "Direction",
    "type": "Int32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "Change",
    "type": "Single",
    "dir": "Input",
    "default": "10"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Distance",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "DeltaWaitDistanceInches.vix",
  "group": "UltrasonicSensor",
  "family": "Sensor",
  "mode": "ChangeDistanceInch",
  "interface": "Change",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.4",
    "directive": "OneInputPort"
   },
   {
    "name": "Direction",
    "type": "Int32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "Change",
    "type": "Single",
    "dir": "Input",
    "default": "10"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "DistanceInches",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "EnergyMeterInVoltage.vix",
  "group": "EnergyMeter",
  "family": "Sensor",
  "mode": "MeasureInVoltage",
  "interface": "Measure",
  "hw": {
   "name": "ES-IN-VOLT",
   "id": "0",
   "range": "0,10",
   "unit": "V"
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "Volts",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "EnergyMeterInCurrent.vix",
  "group": "EnergyMeter",
  "family": "Sensor",
  "mode": "MeasureInCurrent",
  "interface": "Measure",
  "hw": {
   "name": "ES-IN-AMP",
   "id": "1",
   "range": "0,0.5",
   "unit": "A"
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "Current",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "EnergyMeterInWattage.vix",
  "group": "EnergyMeter",
  "family": "Sensor",
  "mode": "MeasureInWatts",
  "interface": "Measure",
  "hw": {
   "name": "ES-IN-WATT",
   "id": "5",
   "range": "0,4",
   "unit": "W"
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "Watts",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "EnergyMeterOutVoltage.vix",
  "group": "EnergyMeter",
  "family": "Sensor",
  "mode": "MeasureOutVoltage",
  "interface": "Measure",
  "hw": {
   "name": "ES-OUT-VOLT",
   "id": "2",
   "range": "0,10",
   "unit": "V"
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "Volts",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "EnergyMeterOutCurrent.vix",
  "group": "EnergyMeter",
  "family": "Sensor",
  "mode": "MeasureOutCurrent",
  "interface": "Measure",
  "hw": {
   "name": "ES-OUT-AMP",
   "id": "3",
   "range": "0,0.5",
   "unit": "A"
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "Current",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "EnergyMeterOutWattage.vix",
  "group": "EnergyMeter",
  "family": "Sensor",
  "mode": "MeasureOutWatts",
  "interface": "Measure",
  "hw": {
   "name": "ES-OUT-WATT",
   "id": "6",
   "range": "0,4",
   "unit": "W"
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "Watts",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "EnergyMeterJoule.vix",
  "group": "EnergyMeter",
  "family": "Sensor",
  "mode": "MeasureJoule",
  "interface": "Measure",
  "hw": {
   "name": "ES-JOULE",
   "id": "4",
   "range": "0,100",
   "unit": "J"
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "Joule",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "EnergyMeterCompareInVoltage.vix",
  "group": "EnergyMeter",
  "family": "Sensor",
  "mode": "CompareInVoltage",
  "interface": "Compare",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "Comparison",
    "type": "Int32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "ThresholdVolt",
    "type": "Single",
    "dir": "Input",
    "default": "5",
    "min": "0"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Volts",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "EnergyMeterCompareInCurrent.vix",
  "group": "EnergyMeter",
  "family": "Sensor",
  "mode": "CompareInCurrent",
  "interface": "Compare",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "Comparison",
    "type": "Int32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "ThresholdCurr",
    "type": "Single",
    "dir": "Input",
    "default": "0.2",
    "min": "0"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Current",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "EnergyMeterCompareInWatt.vix",
  "group": "EnergyMeter",
  "family": "Sensor",
  "mode": "CompareInWatt",
  "interface": "Compare",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "Comparison",
    "type": "Int32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "ThresholdWatt",
    "type": "Single",
    "dir": "Input",
    "default": "2",
    "min": "0"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Watts",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "EnergyMeterCompareOutVoltage.vix",
  "group": "EnergyMeter",
  "family": "Sensor",
  "mode": "CompareOutVoltage",
  "interface": "Compare",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "ComparisonOut",
    "type": "Int32",
    "dir": "Input",
    "default": "4"
   },
   {
    "name": "ThresholdVolt",
    "type": "Single",
    "dir": "Input",
    "default": "5",
    "min": "0"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Volts",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "EnergyMeterCompareOutCurrent.vix",
  "group": "EnergyMeter",
  "family": "Sensor",
  "mode": "CompareOutCurrent",
  "interface": "Compare",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "ComparisonOut",
    "type": "Int32",
    "dir": "Input",
    "default": "4"
   },
   {
    "name": "ThresholdCurr",
    "type": "Single",
    "dir": "Input",
    "default": "0.2",
    "min": "0"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Current",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "EnergyMeterCompareOutWatt.vix",
  "group": "EnergyMeter",
  "family": "Sensor",
  "mode": "CompareOutWatt",
  "interface": "Compare",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "ComparisonOut",
    "type": "Int32",
    "dir": "Input",
    "default": "4"
   },
   {
    "name": "ThresholdWatt",
    "type": "Single",
    "dir": "Input",
    "default": "2",
    "min": "0"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Watts",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "EnergyMeterCompareJoule.vix",
  "group": "EnergyMeter",
  "family": "Sensor",
  "mode": "CompareOutJoule",
  "interface": "Compare",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "Comparison",
    "type": "Int32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "ThresholdJoule",
    "type": "Single",
    "dir": "Input",
    "default": "50",
    "min": "0"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Joule",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "EnergyMeterChangeInVoltage.vix",
  "group": "EnergyMeter",
  "family": "Sensor",
  "mode": "ChangeInVoltage",
  "interface": "Change",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "Direction",
    "type": "UInt32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "AmountVolt",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Volts",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "EnergyMeterChangeInCurrent.vix",
  "group": "EnergyMeter",
  "family": "Sensor",
  "mode": "ChangeInCurrent",
  "interface": "Change",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "Direction",
    "type": "UInt32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "AmountCurr",
    "type": "Single",
    "dir": "Input",
    "default": "0.1"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Current",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "EnergyMeterChangeInWatt.vix",
  "group": "EnergyMeter",
  "family": "Sensor",
  "mode": "ChangeInWatt",
  "interface": "Change",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "Direction",
    "type": "UInt32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "AmountWatt",
    "type": "Single",
    "dir": "Input",
    "default": "0.5"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Watts",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "EnergyMeterChangeOutVoltage.vix",
  "group": "EnergyMeter",
  "family": "Sensor",
  "mode": "ChangeOutVoltage",
  "interface": "Change",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "Direction",
    "type": "UInt32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "AmountVolt",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Volts",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "EnergyMeterChangeOutCurrent.vix",
  "group": "EnergyMeter",
  "family": "Sensor",
  "mode": "ChangeOutCurrent",
  "interface": "Change",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "Direction",
    "type": "UInt32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "AmountCurr",
    "type": "Single",
    "dir": "Input",
    "default": "0.1"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Current",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "EnergyMeterChangeOutWatt.vix",
  "group": "EnergyMeter",
  "family": "Sensor",
  "mode": "ChangeOutWatt",
  "interface": "Change",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "Direction",
    "type": "UInt32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "AmountWatt",
    "type": "Single",
    "dir": "Input",
    "default": "0.5"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Watts",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "EnergyMeterChangeJoule.vix",
  "group": "EnergyMeter",
  "family": "Sensor",
  "mode": "ChangeJoule",
  "interface": "Change",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.3",
    "directive": "OneInputPort"
   },
   {
    "name": "Direction",
    "type": "UInt32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "Amount",
    "type": "Single",
    "dir": "Input",
    "default": "10"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Joule",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "VolumeValue.vix",
  "group": "SoundSensor",
  "family": "Sensor",
  "mode": "measuredB",
  "interface": "Measure",
  "hw": {
   "name": "NXT-SND-DB",
   "id": "0",
   "range": "0,100",
   "unit": "dB"
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.2",
    "directive": "OneInputPort"
   },
   {
    "name": "Value",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "VolumeValuedBa.vix",
  "group": "SoundSensor",
  "family": "Sensor",
  "mode": "measuredBa",
  "interface": "Measure",
  "hw": {
   "name": "NXT-SND-DBA",
   "id": "1",
   "range": "0,100",
   "unit": "dBa"
  },
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.2",
    "directive": "OneInputPort"
   },
   {
    "name": "ValuedBa",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "VolumeCompare.vix",
  "group": "SoundSensor",
  "family": "Sensor",
  "mode": "comparedB",
  "interface": "Compare",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.2",
    "directive": "OneInputPort"
   },
   {
    "name": "Comparison",
    "type": "Int32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "Threshold Value",
    "type": "Single",
    "dir": "Input",
    "default": "50",
    "min": "0",
    "max": "100"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Value",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "VolumeCompareDBA.vix",
  "group": "SoundSensor",
  "family": "Sensor",
  "mode": "comparedBa",
  "interface": "Compare",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.2",
    "directive": "OneInputPort"
   },
   {
    "name": "Comparison",
    "type": "Int32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "Threshold Value",
    "type": "Single",
    "dir": "Input",
    "default": "50",
    "min": "0",
    "max": "100"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "ValuedBa",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "DeltaWaitVolume.vix",
  "group": "SoundSensor",
  "family": "Sensor",
  "mode": "ChangedB",
  "interface": "Change",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.2",
    "directive": "OneInputPort"
   },
   {
    "name": "Direction",
    "type": "UInt32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "Change",
    "type": "Single",
    "dir": "Input",
    "default": "10"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "Value",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "DeltaWaitVolumedBa.vix",
  "group": "SoundSensor",
  "family": "Sensor",
  "mode": "ChangedBa",
  "interface": "Change",
  "params": [
   {
    "name": "Port",
    "dir": "Input",
    "default": "1.2",
    "directive": "OneInputPort"
   },
   {
    "name": "Direction",
    "type": "UInt32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "Change",
    "type": "Single",
    "dir": "Input",
    "default": "10"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "ValuedBa",
    "type": "Single",
    "dir": "Output"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "SoundCalibrateMin.vix",
  "group": "SoundSensor",
  "family": "Sensor",
  "mode": "CalibrateMinSound",
  "category": "dB",
  "params": [
   {
    "name": "CalibrateValueMin",
    "type": "Single",
    "dir": "Input",
    "default": "0",
    "min": "0",
    "max": "100"
   }
  ]
 },
 {
  "vix": "SoundCalibrateMax.vix",
  "group": "SoundSensor",
  "family": "Sensor",
  "mode": "CalibrateMaxSound",
  "category": "dB",
  "params": [
   {
    "name": "CalibrateValueMax",
    "type": "Single",
    "dir": "Input",
    "default": "100",
    "min": "0",
    "max": "100"
   }
  ]
 },
 {
  "vix": "SoundCalibrateDefault.vix",
  "group": "SoundSensor",
  "family": "Sensor",
  "mode": "CalibrateResetSound",
  "category": "dB",
  "params": []
 },
 {
  "vix": "FileReadText.vix",
  "group": "FileAccess",
  "family": "Advanced",
  "mode": "Text",
  "category": "Read",
  "params": [
   {
    "name": "FileName",
    "type": "String",
    "dir": "Input",
    "default": "abc"
   },
   {
    "name": "Text",
    "type": "String",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "FileReadNumeric.vix",
  "group": "FileAccess",
  "family": "Advanced",
  "mode": "Numeric",
  "category": "Read",
  "params": [
   {
    "name": "FileName",
    "type": "String",
    "dir": "Input",
    "default": "abc"
   },
   {
    "name": "Numeric",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "FileWriteText.vix",
  "group": "FileAccess",
  "family": "Advanced",
  "mode": "Write",
  "params": [
   {
    "name": "FileName",
    "type": "String",
    "dir": "Input",
    "default": "abc"
   },
   {
    "name": "TextIn",
    "type": "String",
    "dir": "Input",
    "default": ""
   }
  ]
 },
 {
  "vix": "FileDelete.vix",
  "group": "FileAccess",
  "family": "Advanced",
  "mode": "Delete",
  "params": [
   {
    "name": "FileName",
    "type": "String",
    "dir": "Input",
    "default": "abc"
   }
  ]
 },
 {
  "vix": "FileClose.vix",
  "group": "FileAccess",
  "family": "Advanced",
  "mode": "Close",
  "params": [
   {
    "name": "FileName",
    "type": "String",
    "dir": "Input",
    "default": "abc"
   }
  ]
 },
 {
  "vix": "X3Placeholder_2A058539-ED76-4476-93FE-CCE8AA559C5A_DataLogMasterOn.vix",
  "group": "Datalogging",
  "family": "Advanced",
  "mode": "On",
  "params": [
   {
    "name": "Name",
    "type": "String",
    "dir": "Input",
    "default": "MyData"
   },
   {
    "name": "Rate",
    "type": "Single",
    "dir": "Input",
    "default": "10",
    "min": "1",
    "max": "1000"
   },
   {
    "name": "Rate Mode",
    "type": "Single",
    "dir": "Input",
    "default": "0"
   }
  ]
 },
 {
  "vix": "X3Placeholder_2A058539-ED76-4476-93FE-CCE8AA559C5A_DataLogMaster.vix",
  "group": "Datalogging",
  "family": "Advanced",
  "mode": "OnForTimeSeconds",
  "category": "OnForTime",
  "params": [
   {
    "name": "Name",
    "type": "String",
    "dir": "Input",
    "default": "MyData"
   },
   {
    "name": "Duration",
    "type": "Single",
    "dir": "Input",
    "default": "10",
    "min": "0"
   },
   {
    "name": "Rate",
    "type": "Single",
    "dir": "Input",
    "default": "10",
    "min": "1",
    "max": "1000"
   },
   {
    "name": "Rate Mode",
    "type": "Single",
    "dir": "Input",
    "default": "0"
   }
  ]
 },
 {
  "vix": "X3Placeholder_2A058539-ED76-4476-93FE-CCE8AA559C5A_DataLogMasterMinutes.vix",
  "group": "Datalogging",
  "family": "Advanced",
  "mode": "OnForTimeMinute",
  "category": "OnForTime",
  "params": [
   {
    "name": "Name",
    "type": "String",
    "dir": "Input",
    "default": "MyData"
   },
   {
    "name": "Duration",
    "type": "Single",
    "dir": "Input",
    "default": "10",
    "min": "0"
   },
   {
    "name": "Rate",
    "type": "Single",
    "dir": "Input",
    "default": "10",
    "min": "1",
    "max": "1000"
   },
   {
    "name": "Rate Mode",
    "type": "Single",
    "dir": "Input",
    "default": "0"
   }
  ]
 },
 {
  "vix": "X3Placeholder_2A058539-ED76-4476-93FE-CCE8AA559C5A_DataLogMasterSingle.vix",
  "group": "Datalogging",
  "family": "Advanced",
  "mode": "SingleMeasurement",
  "params": [
   {
    "name": "Name",
    "type": "String",
    "dir": "Input",
    "default": "MyData"
   }
  ]
 },
 {
  "vix": "X3Placeholder_2A058539-ED76-4476-93FE-CCE8AA559C5A_DataLogStop.vix",
  "group": "Datalogging",
  "family": "Advanced",
  "mode": "Stop",
  "params": [
   {
    "name": "Name",
    "type": "String",
    "dir": "Input",
    "default": "MyData"
   }
  ]
 },
 {
  "vix": "SendMessage.vix",
  "group": "Messaging",
  "family": "Advanced",
  "mode": "SendText",
  "category": "Send",
  "params": [
   {
    "name": "Message Title",
    "type": "String",
    "dir": "Input",
    "default": "abc",
    "directive": "MessageTitle"
   },
   {
    "name": "Receiving Brick Name",
    "type": "String",
    "dir": "Input",
    "default": ""
   },
   {
    "name": "SentMessage",
    "type": "String",
    "dir": "Input",
    "default": ""
   }
  ]
 },
 {
  "vix": "SendMessageNumeric.vix",
  "group": "Messaging",
  "family": "Advanced",
  "mode": "SendNumeric",
  "category": "Send",
  "params": [
   {
    "name": "Message Title",
    "type": "String",
    "dir": "Input",
    "default": "abc",
    "directive": "MessageTitle"
   },
   {
    "name": "Receiving Brick Name",
    "type": "String",
    "dir": "Input",
    "default": ""
   },
   {
    "name": "SentMessage",
    "type": "Single",
    "dir": "Input",
    "default": "0"
   }
  ]
 },
 {
  "vix": "SendMessageBoolean.vix",
  "group": "Messaging",
  "family": "Advanced",
  "mode": "SendBoolean",
  "category": "Send",
  "params": [
   {
    "name": "Message Title",
    "type": "String",
    "dir": "Input",
    "default": "abc",
    "directive": "MessageTitle"
   },
   {
    "name": "Receiving Brick Name",
    "type": "String",
    "dir": "Input",
    "default": ""
   },
   {
    "name": "SentMessage",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   }
  ]
 },
 {
  "vix": "ReceiveMessage.vix",
  "group": "Messaging",
  "family": "Advanced",
  "mode": "ReceiveText",
  "category": "Receive",
  "params": [
   {
    "name": "MailboxId",
    "type": "SByte",
    "dir": "Input",
    "default": "0",
    "directive": "MailboxId"
   },
   {
    "name": "Message Title",
    "type": "String",
    "dir": "Input",
    "default": "abc",
    "directive": "MessageTitle"
   },
   {
    "name": "ReceivedMessage",
    "type": "String",
    "dir": "Output",
    "directive": "ReceivedMessage"
   }
  ]
 },
 {
  "vix": "ReceiveMessageNumeric.vix",
  "group": "Messaging",
  "family": "Advanced",
  "mode": "ReceiveNumeric",
  "category": "Receive",
  "params": [
   {
    "name": "MailboxId",
    "type": "SByte",
    "dir": "Input",
    "default": "0",
    "directive": "MailboxId"
   },
   {
    "name": "Message Title",
    "type": "String",
    "dir": "Input",
    "default": "abc",
    "directive": "MessageTitle"
   },
   {
    "name": "ReceivedMessage",
    "type": "Single",
    "dir": "Output",
    "directive": "ReceivedMessage"
   }
  ]
 },
 {
  "vix": "ReceiveMessageBoolean.vix",
  "group": "Messaging",
  "family": "Advanced",
  "mode": "ReceiveBoolean",
  "category": "Receive",
  "params": [
   {
    "name": "MailboxId",
    "type": "SByte",
    "dir": "Input",
    "default": "0",
    "directive": "MailboxId"
   },
   {
    "name": "Message Title",
    "type": "String",
    "dir": "Input",
    "default": "abc",
    "directive": "MessageTitle"
   },
   {
    "name": "ReceivedMessage",
    "type": "Boolean",
    "dir": "Output",
    "directive": "ReceivedMessage"
   }
  ]
 },
 {
  "vix": "MessageCompareText.vix",
  "group": "Messaging",
  "family": "Advanced",
  "mode": "CompareText",
  "interface": "Compare",
  "params": [
   {
    "name": "Message Title",
    "type": "String",
    "dir": "Input",
    "default": "abc",
    "directive": "MessageTitle"
   },
   {
    "name": "MailboxId",
    "type": "SByte",
    "dir": "Input",
    "default": "0",
    "directive": "MailboxId"
   },
   {
    "name": "Comparison2",
    "type": "Int32",
    "dir": "Input",
    "default": "0"
   },
   {
    "name": "ComparisonText",
    "type": "String",
    "dir": "Input",
    "default": ""
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "ReceivedMessage",
    "type": "String",
    "dir": "Output",
    "directive": "ReceivedMessage"
   }
  ]
 },
 {
  "vix": "MessageCompareNumeric.vix",
  "group": "Messaging",
  "family": "Advanced",
  "mode": "CompareNumeric",
  "interface": "Compare",
  "params": [
   {
    "name": "Message Title",
    "type": "String",
    "dir": "Input",
    "default": "abc",
    "directive": "MessageTitle"
   },
   {
    "name": "MailboxId",
    "type": "SByte",
    "dir": "Input",
    "default": "0",
    "directive": "MailboxId"
   },
   {
    "name": "Comparison",
    "type": "Int32",
    "dir": "Input",
    "default": "4"
   },
   {
    "name": "Threshold",
    "type": "Single",
    "dir": "Input",
    "default": "50"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "ReceivedMessage",
    "type": "Single",
    "dir": "Output",
    "directive": "ReceivedMessage"
   }
  ]
 },
 {
  "vix": "MessageCompareBoolean.vix",
  "group": "Messaging",
  "family": "Advanced",
  "mode": "CompareBoolean",
  "interface": "Compare",
  "params": [
   {
    "name": "Message Title",
    "type": "String",
    "dir": "Input",
    "default": "abc",
    "directive": "MessageTitle"
   },
   {
    "name": "MailboxId",
    "type": "SByte",
    "dir": "Input",
    "default": "0",
    "directive": "MailboxId"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "ReceivedMessage",
    "type": "Boolean",
    "dir": "Output",
    "directive": "ReceivedMessage"
   }
  ]
 },
 {
  "vix": "MessageUpdateText.vix",
  "group": "Messaging",
  "family": "Advanced",
  "mode": "ChangeTextUpdate",
  "interface": "Update",
  "params": [
   {
    "name": "Message Title",
    "type": "String",
    "dir": "Input",
    "default": "abc",
    "directive": "MessageTitle"
   },
   {
    "name": "MailboxId",
    "type": "SByte",
    "dir": "Input",
    "default": "0",
    "directive": "MailboxId"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "ReceivedMessage",
    "type": "String",
    "dir": "Output",
    "directive": "ReceivedMessage"
   }
  ]
 },
 {
  "vix": "MessageUpdateNumeric.vix",
  "group": "Messaging",
  "family": "Advanced",
  "mode": "ChangeNumericUpdate",
  "interface": "Update",
  "params": [
   {
    "name": "Message Title",
    "type": "String",
    "dir": "Input",
    "default": "abc",
    "directive": "MessageTitle"
   },
   {
    "name": "MailboxId",
    "type": "SByte",
    "dir": "Input",
    "default": "0",
    "directive": "MailboxId"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "ReceivedMessage",
    "type": "Single",
    "dir": "Output",
    "directive": "ReceivedMessage"
   }
  ]
 },
 {
  "vix": "MessageUpdateBoolean.vix",
  "group": "Messaging",
  "family": "Advanced",
  "mode": "ChangeBooleanUpdate",
  "interface": "Update",
  "params": [
   {
    "name": "Message Title",
    "type": "String",
    "dir": "Input",
    "default": "abc",
    "directive": "MessageTitle"
   },
   {
    "name": "MailboxId",
    "type": "SByte",
    "dir": "Input",
    "default": "0",
    "directive": "MailboxId"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "ReceivedMessage",
    "type": "Boolean",
    "dir": "Output",
    "directive": "ReceivedMessage"
   }
  ]
 },
 {
  "vix": "MessageChangeValueText.vix",
  "group": "Messaging",
  "family": "Advanced",
  "mode": "ChangeTextValue",
  "interface": "Change",
  "params": [
   {
    "name": "Message Title",
    "type": "String",
    "dir": "Input",
    "default": "abc",
    "directive": "MessageTitle"
   },
   {
    "name": "MailboxId",
    "type": "SByte",
    "dir": "Input",
    "default": "0",
    "directive": "MailboxId"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "ReceivedMessage",
    "type": "String",
    "dir": "Output",
    "directive": "ReceivedMessage"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "MessageChangeValueNumeric.vix",
  "group": "Messaging",
  "family": "Advanced",
  "mode": "ChangeNumericValue",
  "interface": "Change",
  "params": [
   {
    "name": "Message Title",
    "type": "String",
    "dir": "Input",
    "default": "abc",
    "directive": "MessageTitle"
   },
   {
    "name": "MailboxId",
    "type": "SByte",
    "dir": "Input",
    "default": "0",
    "directive": "MailboxId"
   },
   {
    "name": "Direction",
    "type": "Int32",
    "dir": "Input",
    "default": "2"
   },
   {
    "name": "Change",
    "type": "Single",
    "dir": "Input",
    "default": "10"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "ReceivedMessage",
    "type": "Single",
    "dir": "Output",
    "directive": "ReceivedMessage"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "MessageChangeValueBoolean.vix",
  "group": "Messaging",
  "family": "Advanced",
  "mode": "ChangeBooleanValue",
  "interface": "Change",
  "params": [
   {
    "name": "Message Title",
    "type": "String",
    "dir": "Input",
    "default": "abc",
    "directive": "MessageTitle"
   },
   {
    "name": "MailboxId",
    "type": "SByte",
    "dir": "Input",
    "default": "0",
    "directive": "MailboxId"
   },
   {
    "name": "Result",
    "type": "Boolean",
    "dir": "Output",
    "directive": "Result"
   },
   {
    "name": "ReceivedMessage",
    "type": "Boolean",
    "dir": "Output",
    "directive": "ReceivedMessage"
   },
   {
    "name": "i",
    "type": "Int32",
    "dir": "Input",
    "default": "0",
    "directive": "WaitForIteration"
   }
  ]
 },
 {
  "vix": "BluetoothMessagingOn.vix",
  "group": "Bluetooth",
  "family": "Advanced",
  "mode": "On",
  "params": []
 },
 {
  "vix": "BluetoothMessagingOff.vix",
  "group": "Bluetooth",
  "family": "Advanced",
  "mode": "Off",
  "params": []
 },
 {
  "vix": "BluetoothMessagingInitiate.vix",
  "group": "Bluetooth",
  "family": "Advanced",
  "mode": "Initiate",
  "params": [
   {
    "name": "Connect To",
    "type": "String",
    "dir": "Input",
    "default": ""
   }
  ]
 },
 {
  "vix": "BluetoothMessagingClose.vix",
  "group": "Bluetooth",
  "family": "Advanced",
  "mode": "Clear",
  "params": [
   {
    "name": "Connect To",
    "type": "String",
    "dir": "Input",
    "default": ""
   }
  ]
 },
 {
  "vix": "KeepAlive.vix",
  "group": "KeepAlive",
  "family": "Advanced",
  "mode": "KeepAlive",
  "params": [
   {
    "name": "Time until sleep (ms)",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "RawSensorValue.vix",
  "group": "RawSensorValue",
  "family": "Advanced",
  "mode": "Raw",
  "params": [
   {
    "name": "Port Number",
    "type": "Single",
    "dir": "Input",
    "default": "1"
   },
   {
    "name": "Raw Value",
    "type": "Single",
    "dir": "Output"
   }
  ]
 },
 {
  "vix": "RawMotorOn.vix",
  "group": "UnregulatedMotor",
  "family": "Advanced",
  "mode": "UnregulatedMotor",
  "params": [
   {
    "name": "MotorPort",
    "dir": "Input",
    "default": "1.A",
    "directive": "OneOutputPort"
   },
   {
    "name": "Power",
    "type": "Single",
    "dir": "Input",
    "default": "50"
   }
  ]
 },
 {
  "vix": "InvertMotor.vix",
  "group": "InvertMotor",
  "family": "Advanced",
  "mode": "Invert",
  "params": [
   {
    "name": "MotorPort",
    "dir": "Input",
    "default": "1.A",
    "directive": "OneOutputPort"
   },
   {
    "name": "Invert",
    "type": "Boolean",
    "dir": "Input",
    "default": "True"
   }
  ]
 },
 {
  "vix": "StopBlock.vix",
  "group": "StopBlock",
  "family": "Advanced",
  "mode": "Stop",
  "params": []
 },
 {
  "vix": "CommentBlock.vix",
  "group": "CommentBlock",
  "family": "Advanced",
  "mode": "Comment",
  "params": []
 },
 {
  "vix": "neverUsed_D04426AB-522F-477F-86FA-4A1EEEC45449",
  "group": "HWPageManualInput",
  "family": "Sensor",
  "mode": "NoSensor",
  "params": []
 },
 {
  "vix": "neverUsed_24800E4C-0E91-4B6C-A3B7-2C75465F04B8",
  "group": "HWPageManualOutput",
  "family": "Sensor",
  "mode": "NoSensor",
  "params": []
 }
];
