module.exports = {
  testEnvironment: "node",
  testMatch: ["**/updateStudentStatus.test.ts", "**/attendanceSheet.test.ts", "**/updateTeacherStatus.test.ts"],
  transform: {
    "^.+\\.tsx?$": ["ts-jest", {
      tsconfig: { module: "commonjs", jsx: "react-jsx", esModuleInterop: true },
    }],
  },
};
